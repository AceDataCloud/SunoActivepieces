const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const expected = require(path.resolve('package.json'));
const candidate = process.argv.includes('--candidate');
const root = path.join(process.argv[2], 'node_modules', expected.name);
const installed = require(path.join(root, 'package.json'));
if (installed.name !== expected.name || installed.version !== expected.version) throw new Error('Unexpected installed package.');
if ('@activepieces/pieces-common' in installed.dependencies) throw new Error('Unneeded HTTP package remains a direct dependency.');
const fromPiece = createRequire(path.join(root, 'package.json'));
const frameworkVersion = fromPiece('@activepieces/pieces-framework/package.json').version;

const piece = Object.values(require(root)).find(value => value && typeof value.getAction === 'function');
if (!piece) throw new Error('Installed package has no loadable Piece.');
const examples = fs.readdirSync(path.join(root, 'examples')).filter(name => name.endsWith('.json'));
const templates = examples.map(example => {
  const flow = JSON.parse(fs.readFileSync(path.join(root, 'examples', example), 'utf8'));
  const actions = [];
  for (let step = flow.flows[0].trigger.nextAction; step; step = step.nextAction) {
    if (!piece.getAction(step.settings.actionName)) throw new Error('Template action is not installed.');
    if (step.settings.pieceVersion !== installed.version || step.settings.input.auth !== '' ||
        step.settings.errorHandlingOptions.retryOnFailure.value !== false) throw new Error('Unsafe or stale template.');
    actions.push({ action: step.settings.actionName, input_names: Object.keys(step.settings.input) });
  }
  if (['optimize_style', 'generate_lyrics', 'get_tasks'].includes(actions[0].action)) {
    if (actions.length !== 1) throw new Error('Expected one synchronous or read-only action.');
  } else {
    if (actions.length !== 2 || actions[1].action !== 'get_task') throw new Error('Expected one submission and one lookup.');
    const lookup = flow.flows[0].trigger.nextAction.nextAction.settings.input;
    if ((lookup.taskId || lookup.task_id) !== "{{step_1['output']['task_id']}}") throw new Error('Same-task mapping was not retained.');
  }
  return { example, actions };
});
if (templates.length !== 11) throw new Error('Expected eleven credential-free example flows.');
const result = { dependency_versions: { activepieces_framework: frameworkVersion }, unneeded_pieces_common_direct_dependency: false, package: installed.name, version: installed.version, display_name: piece.metadata().displayName, templates, ordinary_public_npm_install: !candidate, template_same_task_mapping: true, empty_connections: true, paid_API_calls: 0, limitation: candidate ? 'Local candidate consumer, not public npm or Activepieces CE.' : 'Fresh public npm consumer, not Activepieces CE server or official shared catalog.' };
fs.mkdirSync('artifacts', { recursive: true });
fs.writeFileSync('artifacts/public-npm-consumer.json', JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify(result));
