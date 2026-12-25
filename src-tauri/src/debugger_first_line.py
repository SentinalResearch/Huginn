"""Asked by debugger.rs before stepping through a file: which Python this is, and where to pause first.

Prints one line of JSON: {"version": "3.12", "line": 5, "error": null}. `line` is the first line
that does something (a docstring at the top is skipped), or null for a file with no code. When
the file can't be read as Python, `error` says why and `line` says where. Never runs the file.
"""
import ast
import json
import sys


def is_text_only(statement):
    """True for a docstring or another bare string, which does nothing when it runs."""
    return isinstance(statement, ast.Expr) and isinstance(statement.value, ast.Constant) and isinstance(statement.value.value, str)


line = error = None
try:
    with open(sys.argv[1], "rb") as file:
        statements = [s for s in ast.parse(file.read()).body if not is_text_only(s)]
    if statements:
        # Python runs a function's decorators first, and they stand above its own line.
        decorators = getattr(statements[0], "decorator_list", [])
        line = min([statements[0].lineno] + [decorator.lineno for decorator in decorators])
except SyntaxError as problem:
    error, line = problem.msg, problem.lineno
except (OSError, ValueError) as problem:
    error = str(problem)
print(json.dumps({"version": "%d.%d" % sys.version_info[:2], "line": line, "error": error}))
