// Keep the scheduler as a named function declaration: some WeChat Worker
// runtimes fail while wrapping an assigned arrow callback's readonly toString.
const schedulerSource = `
function run(steps, checkpoint, sliceMs) {
 function tick() {
  try {
   const until = sliceMs ? Date.now() + sliceMs : 0;
   let remaining = 8;
   do {
    const next = steps.next();
    if (next.done) { worker.postMessage({type:'result',result:next.value}); return; }
    checkpoint(next.value);
   } while (sliceMs && --remaining && Date.now() < until);
   setTimeout(tick,0);
  } catch(error) {
   const message = {type:'error',message:error && error.message ? String(error.message) : '计算失败'};
   if (error && error.name === 'SleepDrawUnresolvedError') message.unresolved = error.detail;
   worker.postMessage(message);
  }
 }
 tick();
}
`

function calculationWorkerEntry(handler) {
  if (!['runBaby', 'runSleep', 'runScore'].includes(handler)) throw Error('Unknown calculation worker')
  return `let run, revision;
worker.onMessage(function receive(message) {
 try {
  if (!run) {
   revision = message.__sleepastRevision;
   globalThis.__sleepastContext = message.__sleepastContext;
   globalThis.__sleepastResources = message.__sleepastResources;
   const engine = require('./calculation.js');
   if (message.__sleepastHandshake) {
    if (engine.resourceRevision() !== revision) throw Error('Resource revision mismatch');
    worker.postMessage({type:'resourceReady',revision});
   }
   run = engine.${handler};
  }
  if (revision !== message.__sleepastRevision) throw Error('Resource revision mismatch');
  run(message);
 } catch(error) {
  worker.postMessage({type:'error',message:error && error.message ? String(error.message) : '后台计算启动失败'});
 }
});
`
}

module.exports = { schedulerSource, calculationWorkerEntry }
