"""code_map module, Python half: reads a Python project and describes how its code connects.

Run by src-tauri/src/code_map.rs as `python -I -c <this file> <project folder>`, with the
project's own Python (the same one the tests use). It prints one JSON object on stdout:

    {"files": [...], "functions": [...], "dataFiles": [...], "skipped": 0}

The shape matches `CodeMap` in src/modules/code_map/types.ts (and the structs in code_map.rs).

Why Python and not Rust: Python's own `ast` module reads Python exactly as Python does, with no
extra dependency. It only *parses* the files; it never imports or runs the person's code, so a
broken or slow program cannot hurt the map. `-I` (isolated mode) also keeps the project folder
off the import path, so a project file named `json.py` cannot replace the real module.

Everything here is a best guess from the text of the code. Calls are matched by name, so a
call through a variable (`handler = save; handler()`) is not seen. That is fine for a picture
of a learner's project; the map says "calls" for what it can see and nothing more.
"""

import ast
import json
import os
import re
import sys

# Folders never worth reading: environments, caches, build output, version control.
SKIPPED_DIRS = {"__pycache__", "node_modules", "site-packages", "build", "dist", "venv", "env"}

# Limits, so a huge folder (someone opened their home folder) still answers quickly.
MAX_FILES = 300
MAX_FILE_BYTES = 300_000
# Most lines of one function sent to the UI; longer functions are cut with a note.
MAX_FUNCTION_LINES = 300
# Most concept chips per function; more is noise for a learner.
MAX_CONCEPTS = 6

# A string that looks like a data file name: "habits.json", "data/scores.csv".
DATA_FILE = re.compile(r"^[\w./ -]+\.(json|csv|tsv|txt|db|sqlite|sqlite3|yaml|yml|toml|xml|dat|log|pkl|pickle|ini|npy|npz|pt|pth)$")

# Methods that write a file or its contents, and ones that read. Matched by attribute name.
WRITE_CALLS = {"dump", "write", "write_text", "write_bytes", "writerow", "writerows", "writelines", "to_csv", "to_json", "savetxt"}
READ_CALLS = {"load", "read", "read_text", "read_bytes", "readlines", "readline", "reader", "DictReader", "read_csv", "read_json", "loadtxt"}

# Methods of lists, dicts, sets and strings: a call to one of these is never matched to a
# project method of the same name (see ProjectIndex.resolve).
CONTAINER_METHODS = {
    "append", "extend", "insert", "remove", "pop", "clear", "copy", "count", "index", "sort", "reverse",
    "get", "items", "keys", "values", "update", "setdefault", "add", "discard", "join", "split",
    "strip", "replace", "format", "lower", "upper", "startswith", "endswith", "read", "write", "close",
}

# Standard modules a learner meets, shown as a concept when a function uses them.
KNOWN_MODULES = {
    "json": "json", "csv": "csv", "sqlite3": "sqlite3", "random": "random", "math": "math",
    "os": "os", "sys": "sys", "re": "regex", "datetime": "datetime", "time": "time",
    "pathlib": "pathlib", "argparse": "argparse", "collections": "collections",
    "itertools": "itertools", "functools": "functools", "typing": "type hints",
    "dataclasses": "dataclasses", "requests": "requests", "subprocess": "subprocess",
    "pytest": "pytest", "unittest": "unittest", "logging": "logging", "shutil": "shutil",
}


def main():
    """Reads the project folder named on the command line and prints its map as JSON."""
    if len(sys.argv) < 2:
        print(json.dumps({"error": "No project folder given."}))
        return
    root = os.path.abspath(sys.argv[1])
    paths, skipped = python_files(root)
    modules = [read_module(root, path) for path in paths]
    index = ProjectIndex(modules)
    functions = []
    for module in modules:
        functions.extend(describe_functions(module, index))
    data_files = sorted({use["file"] for function in functions for use in function["data"]})
    files = [{"path": m.path, "isTest": m.is_test, "error": m.error} for m in modules]
    print(json.dumps({"files": files, "functions": functions, "dataFiles": data_files, "skipped": skipped}))


def python_files(root):
    """The project's .py files, relative to `root` and sorted, and how many were left out."""
    found = []
    for folder, dirs, names in os.walk(root):
        # Prune in place so os.walk never enters skipped folders. A folder with pyvenv.cfg is
        # a virtual environment whatever its name.
        dirs[:] = sorted(d for d in dirs if keep_dir(os.path.join(folder, d), d))
        for name in sorted(names):
            if name.endswith(".py"):
                found.append(os.path.relpath(os.path.join(folder, name), root).replace(os.sep, "/"))
    return found[:MAX_FILES], max(0, len(found) - MAX_FILES)


def keep_dir(path, name):
    """Whether a folder may hold the person's own code (not hidden, not an environment)."""
    if name.startswith(".") or name in SKIPPED_DIRS:
        return False
    return not os.path.exists(os.path.join(path, "pyvenv.cfg"))


def is_test_file(path):
    """pytest's own rule: files named test_*.py or *_test.py hold tests."""
    name = path.rsplit("/", 1)[-1]
    return name.startswith("test_") or name.endswith("_test.py")


class Module:
    """One parsed file: its text, syntax tree (or the error that stopped parsing), and imports."""

    def __init__(self, path, text, tree, error):
        self.path = path
        self.lines = text.splitlines()
        self.tree = tree
        self.error = error
        self.is_test = is_test_file(path)
        # Local name -> module path ("habits") for `import habits as h`.
        self.module_aliases = {}
        # Local name -> (module path, name there) for `from habits import add_habit as add`.
        self.imported_names = {}
        # Module-level NAME = "habits.json" constants, for spotting data files.
        self.constants = {}


def read_module(root, path):
    """Reads and parses one file. A file that does not parse yet keeps its error message."""
    full = os.path.join(root, path)
    try:
        if os.path.getsize(full) > MAX_FILE_BYTES:
            return Module(path, "", None, "Too big to map")
        with open(full, encoding="utf-8", errors="replace") as handle:
            text = handle.read()
        tree = ast.parse(text, filename=path)
    except SyntaxError as error:
        return Module(path, "", None, f"SyntaxError: {error.msg} · line {error.lineno}")
    except (OSError, ValueError) as error:
        return Module(path, "", None, str(error))
    module = Module(path, text, tree, None)
    read_imports_and_constants(module)
    return module


def read_imports_and_constants(module):
    """Fills in a module's imports and string constants from its top level."""
    for node in module.tree.body:
        if isinstance(node, ast.Import):
            for alias in node.names:
                module.module_aliases[alias.asname or alias.name.split(".")[0]] = alias.name
        elif isinstance(node, ast.ImportFrom) and node.module and node.level == 0:
            for alias in node.names:
                module.imported_names[alias.asname or alias.name] = (node.module, alias.name)
        elif isinstance(node, ast.Assign) and is_data_string(node.value):
            for target in node.targets:
                if isinstance(target, ast.Name):
                    module.constants[target.id] = node.value.value


def is_data_string(node):
    """Whether an expression is a string literal that names a data file."""
    return isinstance(node, ast.Constant) and isinstance(node.value, str) and bool(DATA_FILE.match(node.value))


class ProjectIndex:
    """Where every function and module of the project is, for turning a call into a function id."""

    def __init__(self, modules):
        # Dotted module name ("pkg.habits") and its last part ("habits") -> file path.
        self.module_files = {}
        # File path -> {top-level function name: id}, and {class name: {method: id}}.
        self.functions = {}
        self.methods = {}
        # Function name -> ids of every non-test, top-level function with that name.
        self.by_name = {}
        # Method name -> ids of every non-test method with that name, in any class.
        self.methods_by_name = {}
        for module in modules:
            self.add(module)

    def add(self, module):
        """Records one module's functions and the names it can be imported by."""
        dotted = module.path[:-3].replace("/", ".")
        self.module_files[dotted] = module.path
        self.module_files.setdefault(dotted.rsplit(".", 1)[-1], module.path)
        self.functions[module.path] = {}
        self.methods[module.path] = {}
        if module.tree is None:
            return
        for node in module.tree.body:
            if is_function(node):
                function_id = f"{module.path}::{node.name}"
                self.functions[module.path][node.name] = function_id
                if not module.is_test:
                    self.by_name.setdefault(node.name, []).append(function_id)
            elif isinstance(node, ast.ClassDef):
                self.methods[module.path][node.name] = {
                    item.name: f"{module.path}::{node.name}.{item.name}" for item in node.body if is_function(item)
                }
                if not module.is_test:
                    for name, method_id in self.methods[module.path][node.name].items():
                        self.methods_by_name.setdefault(name, []).append(method_id)

    def resolve(self, module, class_name, call, local_objects=None):
        """The id of the function a call goes to, or None when it is not one of the project's.

        `local_objects` maps a variable of the calling function to the methods of the class it
        was made from (`model = TinyGPT(...)`), so `model.backward()` finds TinyGPT.backward.
        """
        target = call.func
        if isinstance(target, ast.Name):
            return self.resolve_name(module, target.id)
        if not isinstance(target, ast.Attribute):
            return None
        if isinstance(target.value, ast.Name):
            owner = target.value.id
            if owner in ("self", "cls") and class_name:
                return self.methods[module.path].get(class_name, {}).get(target.attr)
            if owner in module.module_aliases:
                path = self.module_files.get(module.module_aliases[owner])
                return self.functions.get(path, {}).get(target.attr) if path else None
            methods = self.class_methods(module, owner)
            if methods is None and local_objects:
                methods = local_objects.get(owner)
            if methods is not None:
                return methods.get(target.attr)
        # `library.add_book()` on an object: the variable's class is unknown without running the
        # code, so the call counts only when exactly one class of the project has that method.
        # Dunder names and common container methods are left out, so `books.append()` is not
        # mistaken for a project method named append.
        if target.attr.startswith("__") or target.attr in CONTAINER_METHODS:
            return None
        matches = self.methods_by_name.get(target.attr, [])
        return matches[0] if len(matches) == 1 else None

    def class_methods(self, module, name):
        """The methods of class `name` as seen from `module` (its own class or an imported one), or None."""
        if name in self.methods.get(module.path, {}):
            return self.methods[module.path][name]
        if name in module.imported_names:
            module_name, original = module.imported_names[name]
            path = self.module_files.get(module_name) or self.module_files.get(module_name.rsplit(".", 1)[-1])
            return self.methods.get(path, {}).get(original) if path else None
        return None

    def resolve_name(self, module, name):
        """A plain call `name()`: an import, then the same file, then a unique match elsewhere."""
        if name in module.imported_names:
            module_name, original = module.imported_names[name]
            path = self.module_files.get(module_name) or self.module_files.get(module_name.rsplit(".", 1)[-1])
            if not path:
                return None
            # An imported class, called to make an object, runs its __init__.
            return self.functions[path].get(original) or self.methods[path].get(original, {}).get("__init__")
        if name in self.functions.get(module.path, {}):
            return self.functions[module.path][name]
        # Calling a class makes an object: that runs its __init__, if it has one.
        if name in self.methods.get(module.path, {}):
            return self.methods[module.path][name].get("__init__")
        matches = self.by_name.get(name, [])
        return matches[0] if len(matches) == 1 else None


def is_function(node):
    """Whether a node is a `def` or `async def`."""
    return isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef))


def describe_functions(module, index):
    """Every top-level function and method of one module, described for the map.

    In a test file only the tests themselves are kept: helpers and fixtures there are not the
    person's program, and on the map they would only add boxes between a test and what it checks.
    """
    if module.tree is None:
        return []
    found = []
    for node in module.tree.body:
        if is_function(node) and module.is_test and not node.name.startswith("test"):
            continue
        if is_function(node):
            found.append(describe(module, index, node, None))
        elif isinstance(node, ast.ClassDef):
            found.extend(describe(module, index, item, node.name) for item in node.body if is_function(item))
    return found


def describe(module, index, node, class_name):
    """One function: where it is, what it calls, which data files it touches, what it teaches."""
    qualname = f"{class_name}.{node.name}" if class_name else node.name
    own_id = f"{module.path}::{qualname}"
    calls = []
    objects = local_objects(module, index, node)
    for call in (n for n in ast.walk(node) if isinstance(n, ast.Call)):
        target = index.resolve(module, class_name, call, objects)
        if target and target != own_id and target not in calls:
            calls.append(target)
    end = getattr(node, "end_lineno", node.lineno) or node.lineno
    shown_end = min(end, node.lineno + MAX_FUNCTION_LINES - 1)
    return {
        "id": own_id,
        "file": module.path,
        "name": node.name,
        "qualname": qualname,
        "className": class_name,
        "signature": signature(node, qualname),
        "line": node.lineno,
        "endLine": end,
        "doc": first_doc_line(node),
        "isTest": module.is_test and node.name.startswith("test"),
        "calls": calls,
        # A test's temporary files are not the program's data.
        "data": [] if module.is_test else data_uses(module, node),
        "concepts": concepts(module, node, own_id, class_name),
        "source": "\n".join(module.lines[node.lineno - 1 : shown_end]),
    }


def local_objects(module, index, node):
    """Variables of a function made by calling a project class: {"model": TinyGPT's methods}.

    Only plain `name = ClassName(...)` assignments count; that covers how learners usually make
    objects, without guessing at anything the code does not say.
    """
    found = {}
    for item in ast.walk(node):
        if not (isinstance(item, ast.Assign) and len(item.targets) == 1 and isinstance(item.targets[0], ast.Name)):
            continue
        value = item.value
        if isinstance(value, ast.Call) and isinstance(value.func, ast.Name):
            methods = index.class_methods(module, value.func.id)
            if methods is not None:
                found[item.targets[0].id] = methods
    return found


def signature(node, qualname):
    """A short name for the box: `add_checkin(name)`. Defaults, self and cls are left out to keep it short."""
    args = node.args
    positional = args.posonlyargs + args.args
    required = positional[: len(positional) - len(args.defaults)] if args.defaults else positional
    names = [a.arg for a in required if a.arg not in ("self", "cls")]
    if args.vararg:
        names.append("*" + args.vararg.arg)
    return f"{qualname.rsplit('.', 1)[-1]}({', '.join(names)})"


def first_doc_line(node):
    """The first line of the function's docstring, or "" when it has none."""
    doc = ast.get_docstring(node) or ""
    return doc.strip().split("\n", 1)[0].strip()


def data_uses(module, node):
    """The data files a function names (directly, by constant, or as a default), and whether it reads or writes them."""
    names = []
    for item in ast.walk(node):
        if is_data_string(item):
            names.append(item.value)
        elif isinstance(item, ast.Name) and item.id in module.constants:
            names.append(module.constants[item.id])
    if not names:
        return []
    mode = access_mode(node)
    unique = sorted(set(names), key=names.index)
    return [{"file": name, "mode": mode} for name in unique]


def access_mode(node):
    """'reads', 'writes', 'reads and writes', or 'uses', from the open() modes and file methods inside."""
    reads = writes = False
    for call in (n for n in ast.walk(node) if isinstance(n, ast.Call)):
        name = call_name(call)
        if name == "open":
            mode = open_mode(call)
            writes = writes or any(flag in mode for flag in "wax+")
            reads = reads or "r" in mode or "+" in mode
        elif name in WRITE_CALLS:
            writes = True
        elif name in READ_CALLS:
            reads = True
    if reads and writes:
        return "reads and writes"
    return "writes" if writes else "reads" if reads else "uses"


def call_name(call):
    """The plain name of what is called: `open` for open(), `dump` for json.dump()."""
    if isinstance(call.func, ast.Name):
        return call.func.id
    if isinstance(call.func, ast.Attribute):
        return call.func.attr
    return ""


def open_mode(call):
    """The mode string of an open() call; "r" when none is given (Python's default)."""
    mode = call.args[1] if len(call.args) > 1 else next((k.value for k in call.keywords if k.arg == "mode"), None)
    if isinstance(mode, ast.Constant) and isinstance(mode.value, str):
        return mode.value
    return "r"


def concepts(module, node, own_id, class_name):
    """The ideas a function uses, in the order they first appear, as short chip labels."""
    found = []

    def add(label):
        if label not in found:
            found.append(label)

    if class_name:
        add("classes")
    for item in ast.walk(node):
        for label in concepts_of(module, item, own_id, class_name):
            add(label)
    return found[:MAX_CONCEPTS]


def concepts_of(module, item, own_id, class_name):
    """The concept labels one syntax node shows, if any. Kept as one flat list of plain checks."""
    labels = []
    if isinstance(item, (ast.For, ast.AsyncFor)):
        labels.append("for loops")
    elif isinstance(item, ast.While):
        labels.append("while loops")
    elif isinstance(item, ast.ListComp):
        labels.append("list comprehensions")
    elif isinstance(item, (ast.DictComp, ast.SetComp, ast.GeneratorExp)):
        labels.append("comprehensions")
    elif isinstance(item, ast.Dict):
        labels.append("dicts")
    elif isinstance(item, ast.List):
        labels.append("lists")
    elif isinstance(item, ast.With):
        opens_file = any(isinstance(w.context_expr, ast.Call) and call_name(w.context_expr) == "open" for w in item.items)
        labels.append("with open" if opens_file else "with")
    elif isinstance(item, ast.Try):
        labels.append("try/except")
        labels.extend(handler_names(item))
    elif isinstance(item, ast.JoinedStr):
        labels.append("f-strings")
    elif isinstance(item, ast.Lambda):
        labels.append("lambda")
    elif isinstance(item, (ast.Yield, ast.YieldFrom)):
        labels.append("generators")
    elif isinstance(item, ast.Raise):
        labels.append("raise")
    elif isinstance(item, ast.Assert):
        labels.append("assert")
    elif isinstance(item, ast.Attribute):
        labels.extend(attribute_concepts(module, item))
    elif isinstance(item, ast.Call) and isinstance(item.func, ast.Name):
        if f"{module.path}::{item.func.id}" == own_id and not class_name:
            labels.append("recursion")
    return labels


def handler_names(node):
    """The error names a try statement catches, such as KeyError."""
    names = []
    for handler in node.handlers:
        if isinstance(handler.type, ast.Name):
            names.append(handler.type.id)
    return names


def attribute_concepts(module, item):
    """Concepts from `module.thing`: the standard module, plus a few common methods by name."""
    labels = []
    if isinstance(item.value, ast.Name):
        imported = module.module_aliases.get(item.value.id) or module.imported_names.get(item.value.id, ("",))[0]
        top = imported.split(".")[0]
        if top in KNOWN_MODULES:
            labels.append(KNOWN_MODULES[top])
        if f"{item.value.id}.{item.attr}" == "sys.argv":
            labels.append("sys.argv")
    if item.attr in ("append", "extend", "pop"):
        labels.append("lists")
    elif item.attr in ("get", "items", "keys", "values", "setdefault"):
        labels.append("dicts")
    elif item.attr == "isoformat":
        labels.append("date.isoformat")
    return labels


if __name__ == "__main__":
    try:
        main()
    except Exception as error:  # A bug here must still answer with JSON, so the app can say why.
        print(json.dumps({"error": f"{type(error).__name__}: {error}"}))
