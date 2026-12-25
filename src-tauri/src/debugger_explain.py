"""Says in plain words what each line of a Python file does. Asked by debugger.rs while stepping.

Prints JSON: {"7": {"code": "for day in days:", "says": "Take the next item of `days`…", "goes_into": ["streak"]}, …},
one entry per line the program can pause on. `goes_into` names the person's own functions called on
that line, so the UI offers "Into the function" only where it leads somewhere.

Fixed sentences, not a model: they are there at once, always the same, and always true. The file
is read, never run. Code inside a sentence is in `backticks`.
"""
import ast
import builtins
import json
import os
import sys

# Longer pieces of code are cut, so a sentence stays a sentence.
LONGEST_CODE = 48

CHANGES = {ast.Add: "Add {value} to {name}.", ast.Sub: "Take {value} away from {name}.", ast.Mult: "Multiply {name} by {value}.", ast.Div: "Divide {name} by {value}."}


def code(node):
    """A piece of code in backticks, on one line and not too long."""
    text = node if isinstance(node, str) else " ".join(ast.unparse(node).split())
    text = text.replace("`", "'")
    return "`" + (text if len(text) <= LONGEST_CODE else text[: LONGEST_CODE - 1] + "…") + "`"


def called(node):
    """The name of the plain function `node` calls ("print"), or "" when it is anything else."""
    return node.func.id if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) else ""


def says_store(value, target):
    """`name = value`, by what the value is."""
    if called(value) == "input":
        return f"Ask a question in the Terminal, wait for the answer, and store it as {target}."
    if isinstance(value, (ast.Constant, ast.List, ast.Dict, ast.Tuple, ast.Set, ast.Name)):
        return f"Store {code(value)} as {target}."
    return f"Work out {code(value)}, and store the result as {target}."


def says_with(node):
    """`with open(...) as file:` and other `with` lines."""
    item = node.items[0]
    name = f" as {code(item.optional_vars)}" if item.optional_vars else ""
    if called(item.context_expr) == "open":
        return f"Open the file{name}. It is closed by itself after the indented lines."
    return f"Start {code(item.context_expr)}{name}. It is tidied up by itself after the indented lines."


def says(node, function):
    """The sentence for one statement. `function` is the name of the function it is in, or ""."""
    if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
        return f"Remember the function {code(node.name + '()')} for later. The lines inside it run only when it is called."
    if isinstance(node, ast.ClassDef):
        return f"Set up the class {code(node.name)}, ready to make objects from."
    if isinstance(node, ast.Return):
        gives = f" and give back {code(node.value)}" if node.value else ""
        return f"Finish {code(function + '()')}{gives}."
    if isinstance(node, ast.Assign):
        return says_store(node.value, " and ".join(code(target) for target in node.targets))
    if isinstance(node, ast.AnnAssign):
        return says_store(node.value, code(node.target)) if node.value else f"Note what kind of value {code(node.target)} will hold."
    if isinstance(node, ast.AugAssign):
        return CHANGES.get(type(node.op), "Update {name} with {value}.").format(value=code(node.value), name=code(node.target))
    if isinstance(node, (ast.For, ast.AsyncFor)):
        return f"Take the next item of {code(node.iter)} and call it {code(node.target)}. When there are none left, the loop ends."
    if isinstance(node, ast.While):
        return f"Check {code(node.test)}. As long as it is true, the indented lines run again."
    if isinstance(node, ast.If):
        return f"Check {code(node.test)}, to decide whether the indented lines run."
    if isinstance(node, (ast.With, ast.AsyncWith)):
        return says_with(node)
    if isinstance(node, ast.Import):
        return f"Load {', '.join(code(name.name) for name in node.names)}, so this file can use it."
    if isinstance(node, ast.ImportFrom):
        return f"Get {', '.join(code(name.name) for name in node.names)} from {code('.' * node.level + (node.module or ''))}, so this file can use it."
    if isinstance(node, ast.Try):
        return "Try the indented lines. If one fails, Python looks for an `except` that fits."
    if type(node).__name__ == "Match":  # By name: Python 3.9 has no ast.Match.
        return f"Compare {code(node.subject)} with each `case`, and run the lines of the first that fits."
    if isinstance(node, ast.Raise):
        return f"Stop here with the error {code(node.exc)}." if node.exc else "Pass the same error on."
    if isinstance(node, ast.Assert):
        return f"Make sure {code(node.test)} is true. If it is not, stop with an error."
    if isinstance(node, ast.Break):
        return "Leave the loop now."
    if isinstance(node, ast.Continue):
        return "Skip the rest, and go on with the loop's next round."
    if isinstance(node, ast.Pass):
        return "Do nothing. The line only fills the space."
    if isinstance(node, ast.Delete):
        return f"Remove {', '.join(code(target) for target in node.targets)}."
    if isinstance(node, ast.Expr) and called(node.value) == "print":
        return f"Show {', '.join(code(part) for part in node.value.args) or 'an empty line'} in the Terminal."
    return f"Run {code(node)}."


class Explainer(ast.NodeVisitor):
    """Walks through a file's statements and collects an entry for each line."""

    def __init__(self, folder, lines):
        self.folder, self.lines = folder, lines
        self.entries, self.own, self.function = {}, set(), ""

    def is_own_module(self, module):
        """True when `module` is a file or folder of the project, not a library."""
        path = os.path.join(self.folder, *module.split("."))
        return os.path.isfile(path + ".py") or os.path.isdir(path)

    def collect_own(self, tree):
        """Finds the names that lead to the person's own code: functions here, and imports of their files."""
        for node in ast.walk(tree):
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                self.own.add(node.name)
            elif isinstance(node, ast.ImportFrom) and (node.level or self.is_own_module(node.module or "")):
                self.own.update(name.asname or name.name for name in node.names)
            elif isinstance(node, ast.Import):
                self.own.update((name.asname or name.name).split(".")[0] for name in node.names if self.is_own_module(name.name))

    def goes_into(self, parts):
        """The person's own functions called in `parts` (the statement without its indented lines)."""
        names = []
        for part in parts:
            for call in (node for node in ast.walk(part) if isinstance(node, ast.Call)):
                func = call.func
                if isinstance(func, ast.Name) and func.id in self.own and not hasattr(builtins, func.id):
                    names.append(func.id)
                # `habits.streak()` for their module, `habit.check_in()` for a method they wrote.
                if isinstance(func, ast.Attribute) and (func.attr in self.own or isinstance(func.value, ast.Name) and func.value.id in self.own):
                    names.append(func.attr)
        return sorted(set(names), key=names.index)

    def add(self, node):
        """Adds `node`'s entry, on each of its own lines (a long call can pause on any of them)."""
        inner = [part for name in ("body", "orelse", "finalbody", "handlers") for part in getattr(node, name, []) if isinstance(getattr(node, name), list)]
        parts = [node] if not inner else [part for part in ast.iter_child_nodes(node) if part not in inner]
        # Making a function runs nothing in it: only its decorators and defaults, which are never stepped into.
        into = [] if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) else self.goes_into(parts)
        entry = {"code": self.lines[node.lineno - 1].strip(), "says": says(node, self.function), "goes_into": into}
        first = min([node.lineno] + [decorator.lineno for decorator in getattr(node, "decorator_list", [])])
        last = max(node.lineno, min(part.lineno for part in inner) - 1) if inner else node.end_lineno
        for line in range(first, last + 1):
            self.entries.setdefault(str(line), entry)

    def visit(self, node):
        if isinstance(node, ast.stmt):
            self.add(node)
        elif isinstance(node, ast.ExceptHandler):
            kind = code(node.type) if node.type else "any error"
            self.entries[str(node.lineno)] = {"code": self.lines[node.lineno - 1].strip(), "says": f"Check whether the error is {kind}. If so, the indented lines deal with it.", "goes_into": []}
        outside = self.function
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            self.function = node.name
        self.generic_visit(node)
        self.function = outside


def main():
    with open(sys.argv[1], "rb") as file:
        source = file.read()
    tree = ast.parse(source)
    explainer = Explainer(sys.argv[2], source.decode("utf-8", "replace").splitlines())
    explainer.collect_own(tree)
    explainer.visit(tree)
    print(json.dumps(explainer.entries))


main()
