import {test} from 'node:test'
import assert from 'node:assert/strict'
import {profile} from '../game/profile.js'
test('存储被禁用时仍能改设置和记录成绩，排行只保留分数最高的五次',()=>{
 const p=profile(null,false)
 assert.equal(p.best,0)
 p.save({vol:48,quality:1.5})
 for(let i=0;i<7;i++)p.finish({score:i*110,kills:i,wave:2,phase:'lost',shots:8,hits:i})
 assert.equal(p.settings.vol,48)
 assert.equal(p.best,660)
 assert.deepEqual(p.board.map(r=>r.score),[660,550,440,330,220])
})
test('重新打开后读取成绩，同时丢弃损坏的数据',()=>{
 let store=''
 const memory={setItem:(key,value)=>{store=value},getItem:()=>store}
 const p=profile(memory,false)
 p.finish({score:2400,kills:13,wave:3,phase:'won',shots:55,hits:33})
 const next=profile(memory,false)
 assert.equal(next.best,2400);assert.equal(next.board[0].accuracy,60)
 store='{"settings":{"vol":777,"light":"dark"},"board":[{"score":"bad"}]}'
 const bad=profile(memory,true)
 assert.equal(bad.settings.vol,100);assert.equal(bad.settings.light,0);assert.equal(bad.board.length,0)
})
