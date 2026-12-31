"""Tests for deploy-lambdas.sh. Nothing here talks to AWS or to the live API.

Run: python3 scripts/tests/test_deploy_lambdas.py
"""
import importlib.util
import json
import os
import shutil
import subprocess
import sys
import tempfile
import textwrap
import types
import unittest
import zipfile
from pathlib import Path
from unittest import mock

sys.dont_write_bytecode = True  # keep the checkout clean

REPO = Path(__file__).resolve().parents[2]
FUNCTIONS = REPO / 'lambda-functions'
SECRET = 'SECRET-MARKER'

# Stands in for the aws command. Live code is one zip per function in $FAKE.
FAKE_AWS = r'''#!/usr/bin/env python3
import base64, hashlib, json, os, shutil, sys, zipfile
from pathlib import Path

fake = Path(os.environ['FAKE'])
args = sys.argv[1:]

def option(name):
    return args[args.index(name) + 1] if name in args else None

name = option('--function-name')
code = fake / f'{name}.zip'
arch = fake / f'{name}.arch'

def sha():
    return base64.b64encode(hashlib.sha256(code.read_bytes()).digest()).decode()

def log(line):
    with open(fake / 'log', 'a') as out:
        out.write(line + '\n')

assert args[0] == 'lambda', args
if not code.exists():
    sys.exit('ResourceNotFoundException')
command = args[1]
if command == 'get-function':
    assert option('--query') == '[Configuration.CodeSha256, Configuration.Architectures[0], Code.Location]'
    print(sha(), arch.read_text(), f'fake://{name}', sep='\t')
elif command == 'get-function-configuration':
    query = option('--query')
    print({'CodeSha256': sha(), 'Architectures[0]': arch.read_text()}[query])
elif command == 'update-function-code':
    if os.environ.get('FAKE_FAIL_UPLOAD') == name and not (fake / 'failed').exists():
        (fake / 'failed').touch()
        sys.exit('ServiceException')
    shutil.copy(option('--zip-file')[len('fileb://'):], code)
    arch.write_text(option('--architectures'))
    log(f'upload {name}')
    print(json.dumps({'Environment': {'Variables': {'JWT_SECRET': 'SECRET-MARKER'}}}))
elif command == 'wait':
    assert args[2] == 'function-updated'
elif command == 'invoke':
    event = json.loads(Path(option('--payload')[len('fileb://'):]).read_text())
    with zipfile.ZipFile(code) as archive:
        source = archive.read('lambda_function.py').decode()
    error, reply = None, {'statusCode': 200}
    try:
        compile(source, name, 'exec')
    except SyntaxError:
        error = 'Runtime.UserCodeSyntaxError'
    if not error and '# fake-error' in source:
        error = 'TypeError'
    if not error and event == {}:
        error = 'KeyError'  # the upload processors, old code and new
    if '# fake-status-500' in source:
        reply = {'statusCode': 500}
    if error:
        reply = {'errorType': error}
    Path(args[-1]).write_text(json.dumps(reply))
    log(f'invoke {name}')
    print('Unhandled' if error else 'None')
else:
    sys.exit('unexpected command ' + command)
'''

# Stands in for curl: downloads from $FAKE, and answers as the API would
FAKE_CURL = r'''#!/usr/bin/env python3
import os, shutil, sys, zipfile
from pathlib import Path

fake = Path(os.environ['FAKE'])
args = sys.argv[1:]
url = args[-1]
if url.startswith('fake://'):
    shutil.copy(fake / f'{url[7:]}.zip', args[args.index('-o') + 1])
    sys.exit()

method = args[args.index('-X') + 1]
path = url.split('/v4/')[1]
signed = any(a.startswith(('Cookie:', 'Authorization:')) for a in args)
with zipfile.ZipFile(fake / 'internalJWTAuthenticator.zip') as archive:
    lets_anyone_in = '# fake-open' in archive.read('lambda_function.py').decode()
if os.environ.get('FAKE_API_DOWN'):
    code = 503
elif method == 'OPTIONS':
    code = 204
elif path == 'auth/google':
    code = 400
elif not signed or path == 'image/labels':
    code = 401
else:
    code = 200 if lets_anyone_in else 403
sys.stdout.write(args[args.index('-w') + 1].replace('%{http_code}', str(code)))
'''


def git(where, *args):
    env = dict(os.environ, GIT_AUTHOR_NAME='t', GIT_AUTHOR_EMAIL='t@example.com',
               GIT_COMMITTER_NAME='t', GIT_COMMITTER_EMAIL='t@example.com')
    return subprocess.run(['git', '-C', str(where), *args], check=True, env=env,
                          capture_output=True, text=True).stdout


class DeployScript(unittest.TestCase):
    """The script, run against a copy of the repo and a pretend AWS."""

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.temp = Path(temp.name)
        self.work, self.fake, self.home = (self.temp / n for n in ('work', 'fake', 'home'))
        for folder in (self.fake, self.home, self.temp / 'bin'):
            folder.mkdir()
        for folder in ('scripts', 'lambda-functions'):
            shutil.copytree(REPO / folder, self.work / folder,
                            ignore=shutil.ignore_patterns('__pycache__'))
        for name, text in (('aws', FAKE_AWS), ('curl', FAKE_CURL), ('sleep', '#!/bin/sh\n')):
            program = self.temp / 'bin' / name
            program.write_text(text)
            program.chmod(0o755)

        git(self.temp, 'init', '--bare', '-q', 'origin.git')
        git(self.work, 'init', '-q', '-b', 'development')
        git(self.work, 'add', '.')
        git(self.work, 'commit', '-qm', 'first')
        git(self.work, 'branch', 'master')
        git(self.work, 'remote', 'add', 'origin', str(self.temp / 'origin.git'))
        git(self.work, 'push', '-q', 'origin', 'development', 'master')

        # Live starts out the same as the repo
        for folder in (self.work / 'lambda-functions').iterdir():
            if folder.is_dir():
                self.put_live(folder.name)

    # helpers

    def put_live(self, name, extra=None):
        with zipfile.ZipFile(self.fake / f'{name}.zip', 'w') as archive:
            folder = self.work / 'lambda-functions' / name
            for path in sorted(folder.rglob('*')):
                if path.is_file():
                    archive.writestr(path.relative_to(folder).as_posix(), path.read_bytes())
            for file, text in (extra or {}).items():
                archive.writestr(file, text)
        (self.fake / f'{name}.arch').write_text('arm64')

    def live_code(self, name, file='lambda_function.py'):
        with zipfile.ZipFile(self.fake / f'{name}.zip') as archive:
            return archive.read(file).decode()

    def change(self, name, line='# a change\n', commit=True):
        with open(self.work / 'lambda-functions' / name / 'lambda_function.py', 'a') as out:
            out.write('\n' + line)
        if commit:
            git(self.work, 'commit', '-qam', 'change')
            git(self.work, 'push', '-q', 'origin', 'development')

    def run_script(self, *args, answer='yes\n', **env):
        env = dict(os.environ, FAKE=str(self.fake), HOME=str(self.home),
                   PATH=f"{self.temp / 'bin'}:{os.environ['PATH']}", **env)
        done = subprocess.run(['bash', str(self.work / 'scripts/deploy-lambdas.sh'), *args],
                              input=answer, env=env, capture_output=True, text=True)
        out = done.stdout + done.stderr
        self.assertNotIn(SECRET, out)
        return done.returncode, out

    def uploads(self):
        log = self.fake / 'log'
        lines = log.read_text().split('\n') if log.exists() else []
        return [line.split()[1] for line in lines if line.startswith('upload ')]

    # looking

    def test_look_finds_nothing_when_the_repo_matches(self):
        code, out = self.run_script()
        self.assertEqual(code, 0, out)
        self.assertIn('16 of 16 match', out)
        self.assertIn('Nothing to deploy', out)
        self.assertNotIn('NOTE', out)
        self.assertEqual(self.uploads(), [])

    def test_look_lists_a_change_and_uploads_nothing(self):
        self.change('camera_temperatures')
        code, out = self.run_script()
        self.assertEqual(code, 0, out)
        self.assertIn('camera_temperatures: would be updated', out)
        self.assertIn('lambda_function.py: differs', out)
        self.assertIn('15 of 16 match', out)
        self.assertEqual(self.uploads(), [])

    def test_a_folder_without_a_check_stops_it(self):
        (self.work / 'lambda-functions' / 'new-one').mkdir()
        code, out = self.run_script()
        self.assertNotEqual(code, 0)
        self.assertIn('do not match: new-one', out)

    def test_unknown_names_and_steps_stop_it(self):
        self.assertIn('no function called nope', self.run_script('apply', 'nope')[1])
        self.assertIn("unknown step 'aply'", self.run_script('aply')[1])
        self.assertEqual(self.uploads(), [])

    # applying

    def test_apply_uploads_only_what_changed_and_saves_the_old_code(self):
        old = self.live_code('camera_temperatures')
        self.change('camera_temperatures')
        code, out = self.run_script('apply')
        self.assertEqual(code, 0, out)
        self.assertEqual(self.uploads(), ['camera_temperatures'])
        self.assertIn('# a change', self.live_code('camera_temperatures'))
        self.assertEqual((self.fake / 'camera_temperatures.arch').read_text(), 'arm64')
        saved, = self.home.glob('lambda-backups/*/camera_temperatures.zip')
        with zipfile.ZipFile(saved) as archive:
            self.assertEqual(archive.read('lambda_function.py').decode(), old)
        with zipfile.ZipFile(self.fake / 'camera_temperatures.zip') as archive:
            self.assertEqual({i.external_attr >> 16 for i in archive.infolist()}, {0o100644})
        self.assertIn('Nothing to deploy', self.run_script()[1])

    def test_apply_can_be_limited_to_named_functions(self):
        self.change('camera_temperatures')
        self.change('camera_batteries')
        code, out = self.run_script('apply', 'camera_batteries')
        self.assertEqual(code, 0, out)
        self.assertEqual(self.uploads(), ['camera_batteries'])

    def test_apply_does_nothing_without_yes(self):
        self.change('camera_temperatures')
        code, out = self.run_script('apply', answer='y\n')
        self.assertNotEqual(code, 0)
        self.assertIn('not confirmed', out)
        self.assertEqual(self.uploads(), [])

    def test_upload_processors_pass_when_they_fail_as_they_did_before(self):
        self.change('security_cam_video_added')
        code, out = self.run_script('apply')
        self.assertEqual(code, 0, out)
        self.assertIn('uploaded and checked', out)

    def assert_put_back(self, name, line, reason):
        old = self.live_code(name)
        self.change(name, line)
        code, out = self.run_script('apply')
        self.assertNotEqual(code, 0, out)
        self.assertIn(reason, out)
        self.assertIn('back on its old code', out)
        self.assertEqual(self.live_code(name), old)
        self.assertEqual(self.uploads(), [name, name])

    def test_code_that_does_not_load_is_put_back(self):
        self.assert_put_back('camera_temperatures', 'def broken(:\n', 'does not load')

    def test_code_that_newly_fails_is_put_back(self):
        self.assert_put_back('security_cam_video_added', '# fake-error\n', 'fails with TypeError')

    def test_code_that_newly_answers_500_is_put_back(self):
        self.assert_put_back('camera_temperatures', '# fake-status-500\n', 'now answers 500')

    def test_a_check_that_lets_anyone_in_is_put_back(self):
        self.assert_put_back('internalJWTAuthenticator', '# fake-open\n', 'answers differently')

    def test_a_failure_stops_before_the_next_function(self):
        self.change('camera_batteries', 'def broken(:\n')
        self.change('camera_temperatures')
        code, out = self.run_script('apply')
        self.assertNotEqual(code, 0)
        self.assertNotIn('camera_temperatures', self.uploads())

    def test_a_failed_upload_leaves_the_old_code(self):
        old = self.live_code('camera_temperatures')
        self.change('camera_temperatures')
        code, out = self.run_script('apply', FAKE_FAIL_UPLOAD='camera_temperatures')
        self.assertNotEqual(code, 0)
        self.assertIn('back on its old code', out)
        self.assertEqual(self.live_code('camera_temperatures'), old)

    def test_apply_stops_if_the_api_is_already_failing(self):
        self.change('camera_temperatures')
        code, out = self.run_script('apply', FAKE_API_DOWN='1')
        self.assertNotEqual(code, 0)
        self.assertIn('before any change', out)
        self.assertEqual(self.uploads(), [])
        code, out = self.run_script('apply', FAKE_API_DOWN='1', IGNORE_API='1')
        self.assertEqual(code, 0, out)
        self.assertEqual(self.uploads(), ['camera_temperatures'])

    # changes made in AWS

    def test_a_change_made_in_aws_is_left_alone_unless_forced(self):
        source = self.work / 'lambda-functions/camera_temperatures/lambda_function.py'
        original = source.read_text()
        source.write_text(original + '\n# edited in the console\n')
        self.put_live('camera_temperatures')
        source.write_text(original)
        code, out = self.run_script('apply')
        self.assertEqual(code, 0, out)
        self.assertIn('LEFT ALONE', out)
        self.assertIn('never been in the repo', out)
        self.assertEqual(self.uploads(), [])
        code, out = self.run_script('apply', FORCE='camera_temperatures')
        self.assertEqual(code, 0, out)
        self.assertEqual(self.uploads(), ['camera_temperatures'])

    def test_a_file_only_in_aws_is_not_removed(self):
        self.put_live('camera_temperatures', {'vendored/library.py': 'x = 1\n'})
        code, out = self.run_script('apply')
        self.assertEqual(code, 0, out)
        self.assertIn('LEFT ALONE', out)
        self.assertEqual(self.uploads(), [])

    # the checkout

    def assert_refuses(self, reason):
        code, out = self.run_script('apply')
        self.assertNotEqual(code, 0, out)
        self.assertIn(reason, out)
        self.assertEqual(self.uploads(), [])
        self.assertIn('NOTE: apply would refuse', self.run_script()[1])

    def test_uncommitted_changes_are_refused(self):
        self.change('camera_temperatures', commit=False)
        self.assert_refuses('uncommitted')

    def test_unmerged_commits_are_refused(self):
        self.change('camera_temperatures', commit=False)
        git(self.work, 'commit', '-qam', 'not pushed')
        self.assert_refuses('not the latest development or master')

    def test_deploying_master_behind_development_warns(self):
        self.change('camera_temperatures')
        self.run_script('apply')
        git(self.work, 'switch', '-q', 'master')
        code, out = self.run_script('apply', answer='no\n')
        self.assertIn('putting older code live', out)

    # restoring

    def test_restore_puts_the_old_code_back(self):
        old = self.live_code('camera_temperatures')
        self.change('camera_temperatures')
        self.run_script('apply')
        saved, = self.home.glob('lambda-backups/*')
        code, out = self.run_script('restore', str(saved))
        self.assertEqual(code, 0, out)
        self.assertEqual(self.live_code('camera_temperatures'), old)

    def test_restore_needs_saved_code(self):
        self.assertIn('no saved code', self.run_script('restore', str(self.home))[1])


class TestCalls(unittest.TestCase):
    """The real handlers, given their test requests, must not write anything."""

    WRITES = {'put', 'put_item', 'put_object', 'update_item', 'delete', 'delete_item', 'delete_object',
              'batch_writer', 'upload_file', 'upload_fileobj', 'copy_object', 'create_job',
              'publish', 'send_message', 'invoke'}

    def pretend_modules(self, calls):
        writes = self.WRITES
        metadata = json.dumps({'cameras': [], 'filters': {}, 'camera-last-video': {}}).encode()

        class Body:
            def read(self):
                return metadata

        class Service:
            def __getattr__(self, method):
                def call(*args, **kwargs):
                    calls.append(method)
                    assert method not in writes, f'writes with {method}'
                    if method in ('client', 'resource', 'Table', 'Object', 'ObjectSummary'):
                        return Service()
                    if method == 'query':
                        return {'Items': [], 'ScannedCount': 0}
                    if method in ('get', 'get_object'):
                        return {'Body': Body(), 'Metadata': {}}
                    return 'https://example.com/signed'
                return call

        class Condition:
            def __getattr__(self, method):
                return lambda *args, **kwargs: self

            def __and__(self, other):
                return self

            __invert__ = lambda self: self

        def module(name, **contents):
            made = types.ModuleType(name)
            made.__dict__.update(contents)
            return made

        def bad_token(*args, **kwargs):
            raise ValueError('not a token')

        jwt = module('jwt', decode=bad_token, encode=bad_token,
                     ExpiredSignatureError=type('ExpiredSignatureError', (Exception,), {}))
        id_token = module('google.oauth2.id_token', verify_oauth2_token=bad_token)
        requests = module('google.auth.transport.requests', Request=object)
        return {
            'boto3': module('boto3', client=Service().client, resource=Service().resource),
            'boto3.dynamodb': module('boto3.dynamodb'),
            'boto3.dynamodb.conditions': module('boto3.dynamodb.conditions',
                                                Key=lambda name: Condition(), Attr=lambda name: Condition()),
            'botocore': module('botocore'),
            'botocore.exceptions': module('botocore.exceptions', ClientError=type('ClientError', (Exception,), {}),
                                          ParamValidationError=type('ParamValidationError', (Exception,), {})),
            'botocore_rekognition_beta': module('botocore_rekognition_beta'),
            'jwt': jwt,
            'google': module('google'),
            'google.oauth2': module('google.oauth2', id_token=id_token),
            'google.oauth2.id_token': id_token,
            'google.auth': module('google.auth'),
            'google.auth.transport': module('google.auth.transport', requests=requests),
            'google.auth.transport.requests': requests,
        }

    def test_every_test_call_is_read_only(self):
        checks = json.loads((FUNCTIONS / 'deploy-checks.json').read_text())
        self.assertEqual(set(checks), {p.name for p in FUNCTIONS.iterdir() if p.is_dir()})
        # The upload processors stop at the first line that reads the event
        expected_errors = {'security-image-upload-processor-rekognition': KeyError,
                           'security_cam_video_added': KeyError,
                           'gAppsFamilyAuthenticator': Exception}
        context = types.SimpleNamespace(get_remaining_time_in_millis=lambda: 30000)
        environment = {'JWT_SECRET': 'x', 'GOOGLE_CLIENT_ID': 'x'}
        for name, event in checks.items():
            with self.subTest(name), mock.patch.dict(os.environ, environment):
                calls = []
                with mock.patch.dict(sys.modules, self.pretend_modules(calls)), \
                        mock.patch('urllib.request.urlopen', side_effect=ValueError('not a token')), \
                        mock.patch('builtins.print'):
                    spec = importlib.util.spec_from_file_location(
                        'check_' + name.replace('-', '_'), FUNCTIONS / name / 'lambda_function.py')
                    handler = importlib.util.module_from_spec(spec)
                    spec.loader.exec_module(handler)
                    if name in expected_errors:
                        self.assertRaises(expected_errors[name], handler.lambda_handler, dict(event), context)
                    else:
                        reply = handler.lambda_handler(dict(event), context)
                        self.assertLess(reply.get('statusCode', 200), 500, reply)
                self.assertFalse(self.WRITES & set(calls), calls)


if __name__ == '__main__':
    unittest.main()
