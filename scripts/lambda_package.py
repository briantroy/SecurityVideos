"""Reading and writing Lambda packages for deploy-lambdas.sh. Standard library only.

Usage: lambda_package.py <lambda-functions folder> <command> [arguments]
"""
import base64
import hashlib
import json
import sys
import zipfile
from pathlib import Path

# The function never got as far as running its own code
LOAD_ERRORS = {
    'Runtime.ExitError',
    'Runtime.HandlerNotFound',
    'Runtime.ImportModuleError',
    'Runtime.MarshalError',
    'Runtime.UserCodeSyntaxError',
}


def wanted(name):
    return '__pycache__' not in name.split('/') and not name.endswith('.pyc')


def repo_files(folder):
    found = {}
    for path in sorted(folder.rglob('*')):
        name = path.relative_to(folder).as_posix()
        if path.is_file() and wanted(name):
            found[name] = path.read_bytes()
    return found


def package_files(package):
    with zipfile.ZipFile(package) as archive:
        return {info.filename: archive.read(info) for info in archive.infolist()
                if not info.is_dir() and wanted(info.filename)}


def blob_id(data):
    """The name git would give a file with this content."""
    return hashlib.sha1(b'blob %d\0' % len(data) + data).hexdigest()


def write_package(folder, out):
    with zipfile.ZipFile(out, 'w') as archive:
        for name, data in repo_files(folder).items():
            info = zipfile.ZipInfo(name, (1980, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            # Lambda must be able to read the file, whatever the umask here
            info.external_attr = 0o100644 << 16
            archive.writestr(info, data)


def outcome(reply, function_error):
    """What a test call did, as error:status, with - for none."""
    try:
        body = json.loads(Path(reply).read_text())
    except ValueError:
        body = None
    body = body if isinstance(body, dict) else {}
    error = '-' if function_error == 'None' else body.get('errorType', 'unknown')
    return f"{error}:{body.get('statusCode', '-')}"


def broken(status):
    return status.isdigit() and int(status) >= 500


def problem_with(before, after):
    """Why the new code is worse than the old, or None."""
    old_error, old_status = before.rsplit(':', 1)
    new_error, new_status = after.rsplit(':', 1)
    if new_error in LOAD_ERRORS:
        return f'the new code does not load ({new_error})'
    if new_error != '-' and new_error != old_error:
        return f'the test call now fails with {new_error}'
    if broken(new_status) and not broken(old_status):
        return f'the test call now answers {new_status}'
    return None


def main():
    functions = Path(sys.argv[1])
    command, *args = sys.argv[2:]
    checks = json.loads((functions / 'deploy-checks.json').read_text())

    if command == 'names':
        folders = {path.name for path in functions.iterdir()
                   if path.is_dir() and path.name != '__pycache__'}
        if folders != set(checks):
            sys.exit('STOP: deploy-checks.json and the function folders do not match: '
                     + ', '.join(sorted(folders ^ set(checks))))
        unknown = [name for name in args if name not in checks]
        if unknown:
            sys.exit('STOP: there is no function called ' + ', '.join(unknown))
        print(*(args or sorted(checks)))
    elif command == 'event':
        print(json.dumps(checks[args[0]]))
    elif command == 'compare':
        name, package = args
        repo, live = repo_files(functions / name), package_files(package)
        for file in sorted(repo.keys() | live.keys()):
            if file not in live:
                print('added', '-', file, sep='\t')
            elif file not in repo:
                print('removed', blob_id(live[file]), file, sep='\t')
            elif repo[file] != live[file]:
                print('changed', blob_id(live[file]), file, sep='\t')
    elif command == 'zip':
        name, out = args
        write_package(functions / name, out)
    elif command == 'sha':
        print(base64.b64encode(hashlib.sha256(Path(args[0]).read_bytes()).digest()).decode())
    elif command == 'result':
        print(outcome(*args))
    elif command == 'judge':
        problem = problem_with(*args)
        if problem:
            sys.exit('  ' + problem)
    else:
        sys.exit(f'STOP: unknown command {command}')


if __name__ == '__main__':
    main()
