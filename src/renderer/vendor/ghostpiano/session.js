/* Optional Stagehand adapter. The caller owns the subscription and job identity.
   Use one instance per mounted scene. An explicit begin is required for a new job. */
(function(root){
 root.connectGhostPiano = async function(canvas, options={}){
  let active=null, seq=-1,closed=false;
  const piano=await GhostPiano.create(canvas,{...options,onPlay:()=>options.onPlay?.(active)});
  function begin(jobId, initial={}){
   if(closed||!jobId)throw new Error('A live scene and unique generation ID are required');
   active=jobId;seq=-1;
   piano.reset({followScore:true,...initial}).draw(0,true);piano.start()
  }
  function accept({jobId,sequence,score,append,state={}}){
   if(closed||!active||jobId!==active||!Number.isSafeInteger(sequence)||sequence<=seq)return false;
   if(score&&append)throw new Error('Choose score or append for a single event');
   if(score)piano.setScore(score);
   if(append)piano.append(append);
   piano.update(state);seq=sequence;return true
  }
  function close(){closed=true;active=null;piano.destroy()}
  return {begin,accept,close,piano}
 }
})(window);
