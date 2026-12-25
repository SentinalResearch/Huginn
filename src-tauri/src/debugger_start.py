"""Runs the person's program under debugpy. debugger.rs puts this file in Huginn's debugpy folder,
and the Terminal runs it:  python start.py <port> <program.py>

It listens on this Mac only and waits for Huginn to connect. It also keeps an error readable:
without it, the message would first list debugpy's own files, which mean nothing to a learner.
"""
import os
import sys


def only_the_programs_part(start_file, debugpy_folder):
    """Makes the function that prints an uncaught error, from the program's first line on.

    A function made here, and not a plain one, because Python empties this file's names once the
    program takes its place; what a function has been given stays with it.
    """
    print_error = sys.__excepthook__

    def show(kind, error, trace):
        first = trace
        while first:
            file = first.tb_frame.f_code.co_filename
            if file != start_file and not file.startswith((debugpy_folder, "<frozen")):
                break
            first = first.tb_next
        # Nothing of the program in it: then the whole message is the honest one.
        print_error(kind, error.with_traceback(first or trace), first or trace)

    return show


def main():
    start_file = os.path.abspath(__file__)
    port, program = sys.argv[1], sys.argv[2:]
    folder = os.path.join(os.path.dirname(start_file), "%d.%d" % sys.version_info[:2])
    sys.path[0] = folder  # debugpy swaps this for the program's own folder.
    # debugpy otherwise prints a warning about Python's built-in modules. Taken back at once, so
    # the program doesn't find a setting it never made.
    os.environ["PYDEVD_DISABLE_FILE_VALIDATION"] = "1"
    from debugpy.server import cli

    del os.environ["PYDEVD_DISABLE_FILE_VALIDATION"]
    sys.excepthook = only_the_programs_part(start_file, folder)
    sys.argv = [start_file, "--listen", "127.0.0.1:" + port, "--wait-for-client"] + program
    cli.main()


main()
