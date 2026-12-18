import {bootResourceWorker} from '../../../core/src/resources/workerBootstrap'
import type {ReviewBatch} from '../../../core/src/calc/scoreSearch'
import type {ScoreRequest} from '../../../core/src/calc/scorePlan'

bootResourceWorker(async()=>{
  const {runReviewBatch}=await import('../../../core/src/calc/scoreSearch')
  self.onmessage=({data}:MessageEvent<{request:ScoreRequest,batch:ReviewBatch}>)=>{
    self.postMessage({rows:runReviewBatch(data.request,data.batch)})
  }
})
