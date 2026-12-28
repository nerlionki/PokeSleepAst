import {bootResourceWorker} from '../../../core/src/resources/workerBootstrap'
import type {ReviewBatch} from '../../../core/src/calc/scoreSearch'
import type {ScoreRequest} from '../../../core/src/calc/scorePlan'

bootResourceWorker(async()=>{
  const {createScoreHelper}=await import('../../../core/src/calc/scoreSearch')
  let compute:ReturnType<typeof createScoreHelper> | undefined
  self.onmessage=({data}:MessageEvent<{request?:ScoreRequest,batch:ReviewBatch}>)=>{
    if(data.request)compute=createScoreHelper(data.request)
    if(!compute)throw Error('Missing task')
    // Deliver small groups before the primary engine reaches their slots.
    // Do not hold early results behind an expensive rolling-menu policy.
    const batch=data.batch
    const width=batch.phase ? 4 : 1
    for(let offset=0;offset<batch.policies.length;offset+=width){
      const policies=batch.policies.slice(offset,offset+width)
      self.postMessage({offset,rows:compute({...batch,first:batch.first+offset,policies})})
    }
  }
})
