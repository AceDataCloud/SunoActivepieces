"""Install the Suno Piece in disposable Activepieces CE with an isolated HTTPS fixture."""
import base64
import hashlib
import os
from copy import deepcopy
from http.client import HTTPException
import json
from pathlib import Path
import re
import secrets
import sys
import time
from urllib.error import HTTPError
from urllib.parse import quote, urlencode, urlsplit
from urllib.request import Request, urlopen

BASE = "http://127.0.0.1:39131/api/v1"


def request(path, *, token=None, body=None, content_type="application/json", timeout=180):
    headers = {"Content-Type": content_type}
    if token:
        headers["Authorization"] = "Bearer " + token
    if isinstance(body, dict):
        body = json.dumps(body).encode()
    try:
        with urlopen(Request(BASE + path, data=body, headers=headers), timeout=timeout) as response:
            payload = response.read()
            return response.status, json.loads(payload) if payload else None
    except HTTPError as error:
        detail = ''
        try:
            data = json.loads(error.read())
            message = data.get('message') if isinstance(data, dict) else None
            code = data.get('code') if isinstance(data, dict) else None
            if not message and isinstance(data, dict) and isinstance(data.get('params'), dict):
                message = data['params'].get('message')
            if isinstance(code, str) and re.fullmatch(r'[A-Za-z0-9_.-]{1,80}', code):
                detail += f' code={code}'
            if isinstance(message, str) and not re.search(r'token|secret|password|credential|bearer', message, re.I):
                detail += ' message=' + message[:300]
        except (ValueError, TypeError):
            pass
        raise RuntimeError(f"CE returned HTTP {error.code} for {path.split('?')[0]}{detail}") from None


def wait_for_ce():
    for _ in range(90):
        try:
            if request("/flags", timeout=3)[0] == 200:
                return
        except (OSError, HTTPException, RuntimeError, ValueError):
            time.sleep(2)
    raise RuntimeError("Activepieces CE did not become ready")


def archive_request(pack, archive):
    boundary = "ActivepiecesArchive" + secrets.token_hex(16)
    prefix = ("--" + boundary + "\r\n").encode()
    fields = {
        "packageType": "ARCHIVE",
        "scope": "PLATFORM",
        "pieceName": pack["name"],
        "pieceVersion": pack["version"],
    }
    parts = [
        prefix + f'Content-Disposition: form-data; name="{key}"\r\n\r\n{value}\r\n'.encode()
        for key, value in fields.items()
    ]
    parts.append(prefix + f'Content-Disposition: form-data; name="pieceArchive"; filename="{archive.name}"\r\n'
                 'Content-Type: application/gzip\r\n\r\n'.encode() + archive.read_bytes() + b"\r\n")
    parts.append(("--" + boundary + "--\r\n").encode())
    return b"".join(parts), "multipart/form-data; boundary=" + boundary



def read_registry(url):
    parsed = urlsplit(url)
    assert parsed.scheme == 'https' and parsed.netloc == 'registry.npmjs.org'
    with urlopen(Request(url, headers={'Cache-Control': 'no-cache'}), timeout=30) as response:
        assert response.status == 200 and urlsplit(response.geturl()).netloc == 'registry.npmjs.org'
        return response.read()


def verify_public_assembly(pack, archive, output):
    name, version = pack['name'], pack['version']
    metadata_url = 'https://registry.npmjs.org/' + quote(name, safe='@') + '/' + version
    metadata = json.loads(read_registry(metadata_url))
    assert (metadata['name'], metadata['version']) == (name, version)
    archive_url = metadata['dist']['tarball']
    data = read_registry(archive_url)
    sha512 = hashlib.sha512(data)
    integrity = 'sha512-' + base64.b64encode(sha512.digest()).decode()
    assert metadata['dist']['integrity'] == pack['integrity'] == integrity
    assert data == archive.read_bytes()
    attestation_url = metadata['dist']['attestations']['url']
    statement = next(item for item in json.loads(read_registry(attestation_url))['attestations']
                     if item['predicateType'] == 'https://slsa.dev/provenance/v1')
    envelope = statement['bundle']['dsseEnvelope']
    assert envelope['signatures']
    attestation = json.loads(base64.b64decode(envelope['payload']))
    assert any(subject['digest'].get('sha512') == sha512.hexdigest() for subject in attestation['subject'])
    definition = attestation['predicate']['buildDefinition']
    workflow = definition['externalParameters']['workflow']
    repo = 'https://github.com/AceDataCloud/SunoActivepieces'
    source_commit = os.environ['GITHUB_SHA']
    assert workflow['repository'] == repo and workflow['ref'] == 'refs/tags/v' + version
    assert any(item['digest'].get('gitCommit') == source_commit for item in definition['resolvedDependencies'])
    proof = {'package': name, 'version': version, 'metadata_url': metadata_url, 'tarball_url': archive_url,
             'integrity': integrity, 'sha256': hashlib.sha256(data).hexdigest(),
             'attestation_url': attestation_url, 'workflow': workflow, 'source_commit': source_commit,
             'subject_matches_archive': True}
    (output / archive.name).write_bytes(data)
    (output / 'npm-proof.json').write_text(json.dumps(proof, indent=2) + '\n')


def main():
    mode = sys.argv[3] if len(sys.argv) > 3 else 'ARCHIVE'
    assert mode in ('ARCHIVE', 'REGISTRY')
    pack = json.loads(Path(sys.argv[1]).read_text())[0]
    archive = Path(pack['filename'])
    if mode == 'REGISTRY':
        verify_public_assembly(pack, archive, Path(sys.argv[2]).parent)
    config = json.loads(Path('scripts/ce-fixture-cases.json').read_text())
    example = json.loads(Path('examples/suno-custom-quickstart.json').read_text())
    flow = example['flows'][0]
    wait_for_ce()
    status, admin = request('/authentication/sign-up', body={
        'email': 'ace-native-fixture@example.com', 'password': secrets.token_urlsafe(24),
        'firstName': 'Ace', 'lastName': 'Fixture', 'trackEvents': False, 'newsLetter': False,
    })
    assert status in (200, 201) and admin['platformRole'] == 'ADMIN'
    token, project = admin['token'], admin['projectId']
    def api(path, body=None, **options):
        return request(path, token=token, body=body, **options)

    trigger_spec = flow['trigger']['settings']
    assert api('/pieces', {'packageType':'REGISTRY','scope':'PLATFORM','pieceName':trigger_spec['pieceName'],'pieceVersion':trigger_spec['pieceVersion']})[0] == 201
    if mode == 'ARCHIVE':
        body, mimetype = archive_request(pack, archive)
        status, metadata = api('/pieces', body, content_type=mimetype)
    else:
        status, metadata = api('/pieces', {'packageType':'REGISTRY','scope':'PLATFORM','pieceName':pack['name'],'pieceVersion':pack['version']})
    assert status == 201 and (metadata['name'],metadata['version']) == (pack['name'], pack['version'])
    assert metadata['minimumSupportedRelease'] == '0.92.2' and 'utm_source=activepieces' in json.dumps(metadata['auth'])
    with urlopen(metadata['logoUrl'], timeout=20) as logo:
        assert logo.status == 200 and hashlib.sha256(logo.read()).hexdigest() == config['logoSha256']

    expected_actions = {'generate_audio', 'generate_custom_audio', 'extend_audio', 'concat_audio', 'optimize_style', 'create_vox',
                        'generate_lyrics', 'upload_audio', 'cover_audio', 'separate_stems', 'get_task', 'get_tasks'}
    assert metadata['displayName'] == 'Suno'
    assert '/suno/audios' in json.dumps(metadata['auth'])
    assert set(metadata['actions']) == expected_actions
    external_id = 'ce-author-synthetic-connection'
    status, connection = api('/app-connections', {
        'externalId': external_id, 'displayName': 'Synthetic connection', 'projectId': project,
        'pieceName': pack['name'], 'pieceVersion': pack['version'], 'type': 'SECRET_TEXT',
        'value': {'type': 'SECRET_TEXT', 'secret_text': 'ce-package-fixture-only'},
    })
    assert status == 201 and connection['externalId'] == external_id
    auth = "{{connections['" + external_id + "']}}"

    def upload(original, title):
        status, created = api('/flows', {'projectId': project, 'displayName': title})
        assert status in (200, 201)
        flow_path = '/flows/' + created['id'] + '?projectId=' + project
        status, imported = api(flow_path, {'type': 'IMPORT_FLOW', 'request': {
            key: original[key] for key in ('displayName', 'trigger', 'schemaVersion', 'notes')
        }})
        assert status == 200
        return flow_path, created['id'], imported['version']

    def bind(flow_path, step, supplied_inputs):
        settings = step['settings']
        assert settings['pieceName'] == pack['name'] and settings['pieceVersion'] == pack['version']
        assert settings['actionName'] in expected_actions
        assert settings['input']['auth'] == '' and settings['errorHandlingOptions']['retryOnFailure']['value'] is False
        settings['input'] = {'auth': auth, **supplied_inputs}
        status, updated = api(flow_path, {'type': 'UPDATE_ACTION', 'request': step})
        assert status == 200
        return updated['version']

    def execute(version_id, step_name, test_name):
        status, run = api('/sample-data/test-step', {
            'projectId': project, 'flowVersionId': version_id, 'stepName': step_name,
        })
        assert status in (200, 201)
        deadline = time.monotonic() + 120
        while time.monotonic() < deadline:
            _, result = api(f"/flow-runs/{run['id']}?projectId={project}", timeout=10)
            if result['status'] in {'RUNNING', 'QUEUED'}:
                time.sleep(.5)
                continue
            return result, result.get('steps', {}).get(step_name, {})
        raise AssertionError('CE did not finish ' + test_name)

    receipts = []

    def verify(case, version_id, step_name, original_id_mapped=False):
        result, observed = execute(version_id, step_name, case['name'])
        if case['expected'] is not None:
            assert result['status'] == 'SUCCEEDED', (case['name'], result.get('failedStep'), observed.get('errorMessage'))
            assert observed.get('output') == case['expected'], (case['name'], observed.get('output'))
        else:
            assert result['status'] != 'SUCCEEDED', case['name']
            details = {key: result.get(key) for key in ('failedStep', 'internalError')}
            details.update(step=observed)
            assert case['error'].lower() in json.dumps(details).lower(), (case['name'], details)
        receipts.append({'case': case['name'], 'flow_status': result['status'],
                         'output': observed.get('output') if case['expected'] is not None else None,
                         'original_id_mapped': original_id_mapped})
        return observed.get('output')

    create, pending, succeeded, *error_cases = config['cases']
    assert create['name'] == 'submit_once' and pending['name'] == 'pending_original' and succeeded['name'] == 'succeeded_original'
    flow_path, flow_id, version = upload(deepcopy(flow), 'Create one custom song and recover its original result')
    first = version['trigger']['nextAction']
    second = first['nextAction']
    assert second['settings']['input']['taskId'] == "{{step_1['output']['task_id']}}"
    version = bind(flow_path, first, create['input'])
    version = bind(flow_path, version['trigger']['nextAction']['nextAction'], {'taskId': "{{step_1['output']['task_id']}}"})
    original_output = verify(create, version['id'], first['name'])
    status, saved = api(flow_path, {'type': 'SAVE_SAMPLE_DATA', 'request': {
        'stepName': first['name'], 'payload': original_output, 'type': 'OUTPUT',
    }})
    assert status == 200
    version = saved['version']
    sample_url = '/sample-data?' + urlencode({'flowId': flow_id, 'flowVersionId': version['id'],
        'stepName': first['name'], 'projectId': project, 'type': 'OUTPUT'})
    assert api(sample_url, timeout=10)[1] == original_output
    verify(pending, version['id'], second['name'], original_id_mapped=True)
    verify(succeeded, version['id'], second['name'], original_id_mapped=True)

    for case in error_cases:
        example = deepcopy(flow)
        step = example['trigger']['nextAction']
        if case['action'] == 'get_task':
            step = step['nextAction']
        step.pop('nextAction', None)
        step['name'] = 'step_1'
        step['settings']['actionName'] = case['action']
        step['settings']['input'] = {'auth': ''}
        step['settings']['propertySettings'] = {key: {'type': 'MANUAL'} for key in case['input']}
        example['trigger']['nextAction'] = step
        flow_path, _, version = upload(example, case['name'])
        version = bind(flow_path, version['trigger']['nextAction'], case['input'])
        verify(case, version['id'], step['name'])

    log = Path(sys.argv[2]).parent / 'fixture-requests.jsonl'
    lines = [json.loads(line) for line in log.read_text().splitlines()]
    assert lines == [{'method': 'POST', 'path': case['route'], 'case': case['name'], 'status': case['response']['status']}
                     for case in config['cases'] if case['request'] is not None], lines
    result = {'host': 'activepieces/activepieces:' + os.environ.get('CE_HOST_VERSION', '0.94.0'), 'package': pack['name'], 'version': pack['version'], 'source': mode,
              'archive_sha256': hashlib.sha256(archive.read_bytes()).hexdigest(), 'install_http': 201, 'import_http': 200,
              'actions': list(metadata['actions']), 'logo_sha256': config['logoSha256'],
              'retries_disabled': True, 'same_task_mapped': True, 'cases': receipts, 'fixture_requests': lines,
              'production_api_requests': 0, 'paid_calls': 0}
    encoded = json.dumps(result, ensure_ascii=False, indent=2) + '\n'
    Path(sys.argv[2]).write_text(encoded)
    print(encoded, end='')


if __name__ == '__main__':
    main()
