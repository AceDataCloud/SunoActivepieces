"""Install the exact public Pieces, import shipped examples, and test synthetic lookups in CE."""

from copy import deepcopy
from http.client import HTTPException
import importlib.util
import json
from pathlib import Path
import re
import secrets
import time
from urllib.parse import urlencode

BASE = Path(__file__).with_name('verify-intake-ce.py')
SPEC = importlib.util.spec_from_file_location('intake', BASE)
INTAKE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(INTAKE)
OUT = INTAKE.OUT

ACTION = {'veo': 'veo', 'wan': 'wan', 'google-search': 'google-search'}
QUERY_NAMES = {
    'get_task', 'retrieve', 'retrieve_task',
    'seedream_task_retrieve', 'happyhorse_task_retrieve', 'nano_banana_task_retrieve',
}


def wait_for_ce():
    for _ in range(90):
        try:
            if INTAKE.request('/flags', timeout=5)[0] == 200:
                return
        except (OSError, HTTPException, RuntimeError, json.JSONDecodeError):
            pass
        time.sleep(2)
    raise RuntimeError('CE did not become ready')


def steps(trigger):
    current = trigger.get('nextAction')
    while current:
        yield current
        current = current.get('nextAction')


def find_example(slug, name):
    candidates = json.loads((OUT / f'ce-intake-example-{slug}.json').read_text())
    for candidate in candidates:
        flow = candidate['flow']
        if any(step['settings'].get('pieceName') == name and step['settings'].get('actionName') in QUERY_NAMES
               for step in steps(flow['trigger'])):
            return candidate
    raise AssertionError(f'No shipped task-query example for {name}: {[row["path"] for row in candidates]}')


def test_all():
    wait_for_ce()
    status, auth = INTAKE.request('/authentication/sign-up', {
        'email': 'ace-ce-same-task@example.com', 'password': secrets.token_urlsafe(24),
        'firstName': 'Ace', 'lastName': 'CE Test', 'trackEvents': False, 'newsLetter': False,
    })
    assert status in (200, 201) and auth['platformRole'] == 'ADMIN'
    token, project = auth['token'], auth['projectId']

    def api(path, body=None, timeout=165):
        return INTAKE.request(path, body, token, timeout=timeout)

    def install(name, version):
        return api('/pieces', {'packageType': 'REGISTRY', 'scope': 'PLATFORM',
                               'pieceName': name, 'pieceVersion': version})

    def import_flow(flow, name):
        status, created = api('/flows', {'projectId': project, 'displayName': name})
        assert status in (200, 201)
        status, imported = api(f"/flows/{created['id']}?projectId={project}", {
            'type': 'IMPORT_FLOW', 'request': {'displayName': name, 'trigger': flow['trigger'],
              'schemaVersion': flow['schemaVersion'], 'notes': flow.get('notes', [])},
        })
        assert status == 200
        return imported

    def test_step(flow_id, version_id, step_name):
        status, run = api('/sample-data/test-step', {'projectId': project, 'flowVersionId': version_id, 'stepName': step_name})
        assert status in (200, 201)
        run_id = run['id']
        deadline = time.monotonic() + 130
        while time.monotonic() < deadline:
            _, result = api(f'/flow-runs/{run_id}?projectId={project}', timeout=10)
            if result['status'] in {'QUEUED', 'RUNNING'}:
                time.sleep(0.5)
                continue
            if result['status'] != 'SUCCEEDED':
                internal = result.get('internalError') or {}
                details = result.get('failedStep') or {}
                raise AssertionError(f'{step_name} run {result["status"]}. Failed step {details}; internal {internal}')
            step = result.get('steps', {}).get(step_name, {})
            if 'output' in step and step['output'] is not None:
                output = step['output']
                if step.get('outputType') == 'slice':
                    raise AssertionError(f'Unexpected log slice from short fixture output for {step_name}')
                return output
            time.sleep(0.5)
        raise AssertionError(f'Timeout waiting for {step_name}')

    def connect(slug, name, version, flow_id, step):
        connection_id = f'ce-fixture-{slug}'
        connection_status, connection = api('/app-connections', {
            'externalId':connection_id, 'displayName':f'Local fixture {slug}', 'projectId':project,
            'pieceName':name, 'pieceVersion':version, 'type':'SECRET_TEXT',
            'value':{'type':'SECRET_TEXT','secret_text':'ce-lookup-fixture-only'},
        })
        assert connection_status == 201 and connection['externalId'] == connection_id
        connected = deepcopy(step)
        connected['settings']['input']['auth'] = "{{connections['" + connection_id + "']}}"
        status, updated = api(f'/flows/{flow_id}?projectId={project}', {
            'type':'UPDATE_ACTION','request':connected,
        })
        assert status == 200
        return updated

    assert install('@activepieces/piece-manual-trigger', '0.0.8')[0] == 201
    releases = json.loads((OUT / 'ce-intake-registry.json').read_text())
    receipts = []
    for release in releases:
        name, version = release['name'], release['version']
        slug = name.removeprefix('@acedatacloud/piece-')
        receipt = {'package': name, 'version': version}
        try:
            status, metadata = install(name, version)
            assert status == 201 and (name, version) == (metadata['name'], metadata['version'])
            receipt.update(install_http=status, actions=list(metadata['actions']))
            if slug == 'google-search':
                example, = json.loads((OUT / 'ce-intake-example-google-search.json').read_text())
                original = import_flow(example['flow'], 'Published Google Search example')
                search, = steps(original['version']['trigger'])
                settings = search['settings']
                assert (settings['pieceName'], settings['pieceVersion'], settings['actionName']) == (name, version, 'search_google')
                assert settings['actionName'] in metadata['actions'] and settings['input']['auth'] == ''
                updated = connect(slug, name, version, original['id'], search)
                output = test_step(original['id'], updated['version']['id'], search['name'])
                assert output == {'organic':[{'title':'Fixture Activepieces result','link':'https://fixture.invalid/google-search/result'}]}
                receipt.update(example=example['path'], import_http=200, action='search_google', search_result_preserved=True)
                receipts.append(receipt)
                INTAKE.save('task-receipts', receipts)
                print(json.dumps(receipt), flush=True)
                continue
            example = find_example(slug, name)
            flow = example['flow']
            original = import_flow(flow, f'Published example {slug}')
            lookup = next(step for step in steps(original['version']['trigger'])
                          if step['settings'].get('pieceName') == name and step['settings'].get('actionName') in QUERY_NAMES)
            assert lookup['settings']['pieceVersion'] == version
            assert lookup['settings']['actionName'] in metadata['actions']
            receipt.update(example=example['path'], import_http=200, action=lookup['settings']['actionName'])
            candidates = [(key, value) for key, value in lookup['settings']['input'].items()
                          if key in {'taskId', 'task_id', 'id'} and isinstance(value, str) and value.startswith('{{')]
            assert len(candidates) == 1, (slug, list(lookup['settings']['input']))
            field, expression = candidates[0]
            match = re.fullmatch(r"\{\{(step_\d+)(?:\[['\"]output['\"]\]|\.output)(?:\[['\"](task_id|id)['\"]\]|\.(task_id|id))\}\}", expression)
            assert match, (slug, expression)
            producer_name, id_field = match[1], match[2] or match[3]
            producer = next(step for step in steps(original['version']['trigger']) if step['name'] == producer_name)
            creation_retry = producer['settings'].get('errorHandlingOptions', {}).get('retryOnFailure', {}).get('value')
            assert creation_retry is not True, (slug, creation_retry)
            assert lookup['settings']['input'].get('auth') in (None, '', {}), slug
            receipt.update(published_input_field=field, producer_reference=expression, creation_retry_option=creation_retry)
            fixture_id = f'fixture-original-{ACTION[slug]}-0001'
            checked = deepcopy(lookup)
            checked.pop('nextAction', None)
            code = f'export const code = async () => ({json.dumps({id_field: fixture_id})});'
            derived = deepcopy(flow)
            derived['trigger']['nextAction'] = {'type':'CODE','name':producer_name,'displayName':'Synthetic earlier task output','valid':True,'skip':False,
                'settings':{'sourceCode':{'code':code,'packageJson':'{}'},'input':{},'errorHandlingOptions':{}},'nextAction':checked}
            runtime = import_flow(derived, f'Fixture only {slug}')
            receipt['fixture_import_http'] = 200
            flow_id = runtime['id']
            step = next(step for step in steps(runtime['version']['trigger']) if step['name'] == checked['name'])
            updated = connect(slug, name, version, flow_id, step)
            version_id = updated['version']['id']
            earlier = test_step(flow_id, version_id, producer_name)
            assert earlier == {id_field: fixture_id}, (slug, earlier)
            sample_status, saved = api(f'/flows/{flow_id}?projectId={project}', {
                'type':'SAVE_SAMPLE_DATA','request':{'stepName':producer_name,'payload':earlier,'type':'OUTPUT'},
            })
            assert sample_status == 200
            version_id = saved['version']['id']
            sample_url = '/sample-data?' + urlencode({'flowId':flow_id,'flowVersionId':version_id,
                'stepName':producer_name,'projectId':project,'type':'OUTPUT'})
            assert api(sample_url,timeout=10)[1] == earlier
            receipt['saved_step_output'] = True
            output = test_step(flow_id, version_id, checked['name'])
            payload = json.dumps(output)
            assert fixture_id in payload and f'https://fixture.invalid/{ACTION[slug]}/' in payload, slug
            assert 'ce-lookup-fixture-only' not in payload
            receipt.update(same_task_query=True, task_id=fixture_id, result_preserved=True)
        except Exception as error:
            receipt['error'] = str(error)
        receipts.append(receipt)
        INTAKE.save('task-receipts', receipts)
        print(json.dumps(receipt), flush=True)
    incomplete = [
        row['package'] for row in receipts
        if not (row.get('same_task_query') or row.get('search_result_preserved'))
    ]
    assert not incomplete, incomplete
    seen = [json.loads(line) for line in (OUT / 'fixture-requests.jsonl').read_text().splitlines()]
    assert len(seen) == 3 and {item['service'] for item in seen} == set(ACTION.values()), seen
    assert all(item['allowed'] and item['hasFixtureAuth'] for item in seen), seen


if __name__ == '__main__':
    test_all()
