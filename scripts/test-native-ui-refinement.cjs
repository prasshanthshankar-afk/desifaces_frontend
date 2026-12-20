const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const BASE = 'c7e4323b5b97722a2846a53f604f74ffd2bfef6c';
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const baseline = file => cp.execFileSync('git', ['show', BASE + ':' + file], {cwd:root, encoding:'utf8', maxBuffer: 4*1024*1024});
const normalized = s => s.replace(/[ \t]+$/gm, '').replace(/\r\n/g, '\n');
function callbacks(source) {
  const sf = ts.createSourceFile('screen.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found = new Map();
  function visit(n) {
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer && ts.isCallExpression(n.initializer)) {
      const callee = n.initializer.expression.getText(sf);
      if (/(^|\.)useCallback$/.test(callee)) found.set(n.name.text, normalized(n.initializer.getText(sf)));
    }
    ts.forEachChild(n, visit);
  }
  visit(sf);
  return found;
}
const workflowScreens = [
  'src/features/face/MultiPersonFaceCohortDenseScreen.tsx',
  'src/features/face/MultiPersonFaceSavedWorkScreen.tsx',
  'src/features/face/MultiPersonFaceDirectorScreen.tsx',
  'src/features/face/SharedSceneSetupScreen.tsx',
  'src/features/audio/MultiPersonAudioWorkspaceScreen.tsx',
  'src/features/fusion/MultiPersonFusionDenseScreen.tsx',
  'src/features/fusion/SharedSceneFusionScreen.tsx',
  'src/features/story/MultiPersonStoryFinalScreen.tsx',
  'src/features/dashboard/ClassicDashboard.tsx',
  'src/features/dashboard/TeslaDashboard.tsx',
  'src/features/media/MediaLibraryScreen.tsx',
];
for (const file of workflowScreens) {
  test('existing callbacks preserved: ' + path.basename(file), () => {
    const old = callbacks(baseline(file));
    const next = callbacks(read(file));
    let count=0;
    for (const [key, body] of old) {
      // Library row render is intentionally reflowed; its actions are checked below.
      if (file.endsWith('MediaLibraryScreen.tsx') && key === 'renderRow') continue;
      assert.equal(next.get(key), body, file + ' changed callback: ' + key);
      count++;
    }
    assert.ok(count > 0);
  });
}
test('header pricing calculations and Piku request payload are unchanged', () => {
  const header='src/core/ui/DFHeader.tsx';
  const section = text => text.slice(text.indexOf('  const isAuthReady'), text.indexOf('  const showMetaBlock'));
  assert.equal(section(read(header)), section(baseline(header)));
  const assistant='src/features/assistant/AssistantOverlay.tsx';
  assert.equal(callbacks(read(assistant)).get('send'), callbacks(baseline(assistant)).get('send'));
});
test('workflow layout retains every priced, approval, reuse and revision action, no squeezed cast or dialogue rail', () => {
  const face=read(workflowScreens[0]), saved=read(workflowScreens[1]), audio=read(workflowScreens[4]), fusion=read(workflowScreens[5]);
  for (const token of ['choosePresentation(stage, "female")','choosePresentation(stage, "male")','onUseSavedFace(participantId)','checkPrice(stage)','generate(stage)','checkCastPrice()','onPress={generateCast}','review(stage, "approved")','review(stage, "revise")','review(stage, "rejected")','syncStage(stage)','ready_for_pricing','resizeMode="contain"','width: "100%"']) assert.ok(face.includes(token),token);
  assert.ok(!face.includes('viewport.actionWidth'));
  assert.ok(!face.includes('viewport.mediaSize'));
  assert.ok(!saved.includes('styles.reuseBar'));
  assert.ok(saved.includes('onUseSavedFace={openSavedFaces}'));
  for (const token of ['saveProfile(id)','checkConversationPrice()','onPress={generateConversation}','requestRevisions(stages)','requestRevisions([stage])','reviewTurn(stage)','playStage(stage)']) assert.ok(audio.includes(token),token);
  assert.ok(!audio.includes('viewport.actionWidth'));
  for (const token of ['checkPrice(stage)','confirmRender(confirmation.stage, confirmation.preview)','requestRevisions([stage])','requestRevisions(stages)','review(stage)','processingConsent','FinalVideoPlayer']) assert.ok(fusion.includes(token),token);
  const media=read(workflowScreens[10]);
  for (const token of ['openItem(item)','onPrimaryAction(item)','primaryActionLabel(item)','savedConversationTarget(item)','query.fetchNextPage()']) assert.ok(media.includes(token),token);
});
test('platform and protected backend-facing modules unchanged from parity baseline', () => {
  const changes = cp.execFileSync('git',['diff','--name-only',BASE],{cwd:root,encoding:'utf8'}).trim().split('\n');
  const protectedPattern=/^(app\.config\.ts|eas\.json|src\/core\/(api|auth|config|payments|pricing)\/|src\/features\/[^/]+\/api\/|src\/features\/pricing\/|src\/app\/pricing\/)/;
  // The dedicated TestFlight profile and DEV-only build provenance are checked
  // by test-native-testflight.cjs, including exact production configuration parity.
  const allowedBuildFiles = new Set(['app.config.ts','eas.json']);
  // Only the exact reviewed StoreKit timeout candidate is permitted in this DEV
  // release. Every other payment/backend-facing file remains protected.
  const storeKitCandidate = {
    'src/core/payments/appleIap.ts': 'b0dc9c276e113131cc32b1433834954c1797e17a',
    'src/app/pricing/upgrade-confirm.tsx': 'e8d5e9890314b9444a93ba30b3b53344f2fc93bf',
    'src/core/payments/storeKitSubscription.ts': '29f700daaad11c1909ed4c1f40c5aae4860c8ea8'
  };
  for (const [file, blob] of Object.entries(storeKitCandidate)) {
    assert.equal(cp.execFileSync('git',['hash-object',file],{cwd:root,encoding:'utf8'}).trim(),blob,file);
    allowedBuildFiles.add(file);
  }
  assert.deepEqual(changes.filter(file=>protectedPattern.test(file) && !allowedBuildFiles.has(file)),[]);

  require('./test-native-testflight.cjs').verifyBuildIsolation();
});
function loadTS(file) {
  const code=ts.transpileModule(read(file), {compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
  const obj={exports:{}};
  new Function('module','exports',code)(obj,obj.exports);
  return obj.exports;
}
test('responsive mobile widths and larger system fonts choose safe presentation', () => {
  const {studioViewport,stackNativeHeader}=loadTS('src/core/studio/nativeLayout.ts');
  for (const width of [320,360,375,390,430,768,1024]) {
    const normal=studioViewport(width,844,1);
    assert.equal(normal.horizontalPadding,16);
    if(width<700) assert.equal(normal.wide,false);
    assert.equal(studioViewport(width,844,1.5).wide,false);
    assert.equal(stackNativeHeader(width,1.5,'15,691'),true);
  }
  assert.equal(stackNativeHeader(320,1,'15,691'),true);
  assert.equal(stackNativeHeader(390,1,'15,691'),false);
  assert.equal(stackNativeHeader(390,1,'100,000,000'),true);
});
test('hidden native routes highlight their visible tab without changing navigation', () => {
  const {workspaceTabForPath}=loadTS('src/core/studio/workspaceNavigationPresentation.ts');
  for (const [route,tab] of Object.entries({
    '/face/story/s1':'conversation','/(tabs)/face/multi-person':'conversation','/conversation':'conversation','/face':'creator','/audio':'creator','/fusion':'creator','/media/viewer':'media','/dashboard':'dashboard','/settings':'more','/billing':'more',
  })) assert.equal(workspaceTabForPath(route),tab,route);
});
