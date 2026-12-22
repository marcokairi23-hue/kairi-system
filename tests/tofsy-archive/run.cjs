// Run from this folder with PG_BIN set to an isolated local installation.
// No existing connection URL is used. Requires Node 20+, pg and PostgreSQL 17+.
const {Client}=require('pg'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto')
const {execFileSync}=require('node:child_process'), assert=require('node:assert/strict')
const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8')
const review=name=>read('../../supabase/review/arch_03b_'+name+'.sql')
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'arch-test-'))
const cmd=(tool,args)=>execFileSync(path.resolve(process.env.PG_BIN,tool+(process.platform==='win32'?'.exe':'')),args,{windowsHide:true,stdio:tool==='pg_ctl'?'ignore':'pipe',timeout:60000})
const pg={user:'tester',database:'postgres',host:'127.0.0.1',port:crypto.randomInt(40000,57000),password:crypto.randomBytes(32).toString('hex'),ssl:false}
const clients=[]
async function connect(){
  const c=new Client(pg);await c.connect();clients.push(c);return c
}
const uuid=i=>String(i).padStart(32,'0').replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/,'$1-$2-$3-$4-$5')
async function as(c,i){await c.query("set role authenticated");await c.query("select set_config('test.uid',$1,false)",[uuid(i)])}
const one=async(c,sql,args)=>(await c.query(sql,args)).rows[0].v
const lookup=(c,x,details=true)=>one(c,"select public.lookup_tofsy_order($1,$2) v",[x,details])
const numbers=(c,ids=[1,2,3])=>one(c,"select public.tofsy_order_numbers($1) v",[ids.map(uuid)])
let started=false
async function main(){
  const pw=path.join(dir,'pw'),data=path.join(dir,'db')
  fs.writeFileSync(pw,pg.password)
  cmd('initdb',['-D',data,'-U',pg.user,'--pwfile='+pw,'-A','scram-sha-256','--no-locale','-E','UTF8'])
  fs.unlinkSync(pw)
  cmd('pg_ctl',['start','-D',data,'-l',path.join(dir,'log'),'-o','-h 127.0.0.1 -p '+pg.port,'-w'])
  started=true
  const db=await connect(), c=await connect()
  await db.query(read('synthetic.sql'))
  const source=()=>one(db,'select jsonb_agg(to_jsonb(a) order by external_id) v from tofsy_archive_private.arch_orders a')
  const before=await source()
  await db.query(review('reported_installation'))
  await c.query("set role anon")
  await assert.rejects(numbers(c),{code:'42501'})
  await assert.rejects(lookup(c,'9480'),{code:'42501'})
  for(const user of [1,2,3,4,5]){
    await as(c,user)
    const expected=user<3?{[uuid(1)]:'9481',[uuid(2)]:'09481'}:user===3?{[uuid(2)]:'09481'}:{}
    assert.deepEqual(await numbers(c),expected)
    assert.deepEqual(await numbers(c,[]),{})
    assert.deepEqual(await numbers(c,[3]),{})
    await assert.rejects(c.query('select * from tofsy_pilot_private.imports'),{code:'42501'})
    assert.equal(!!(await lookup(c,'9480')),user<3)
    assert.equal(!!(await lookup(c,'9481')),user<3)
  }
  await as(c,1)
  const fixtures={}
  for(const [x,fee] of Object.entries({'9480':'0.00','9482':'270.00','9483':'250.00','9485':'0.00','007':null})){
    const d=await lookup(c,x), s=await lookup(c,x,false)
    assert.equal(d.reported_installation,fee)
    assert.equal(d.source_status,['9480','9482'].includes(x)?'בהכנה':null)
    assert.equal(d.source_agent,'סוכן א׳');assert.equal(d.source_list_agent,'סוכן ב׳')
    assert(!('reported_installation' in s || 'source_status' in s || 'customer_name' in s || 'items' in s))
    assert(!('raw_y' in d || 'normalized_z' in d || 'payload' in d))
    fixtures[x]=d
  }
  fixtures['9481']=await lookup(c,'9481',false)
  assert.equal(fixtures['9481'].order_number,9100)
  assert.equal(await lookup(c,'bogus'),null)
  await db.query("update public.feature_flags set enabled_global=false where key='orders'")
  assert.deepEqual(await numbers(c),{});assert.equal(await lookup(c,'9480'),null)
  await db.query("update public.feature_flags set enabled_global=true where key='orders'")
  if(process.argv.includes('--fixtures'))fs.writeFileSync('fixtures.json',JSON.stringify(fixtures))
  console.log('PASS read migration, RLS, roles, disabled screen, linked order, fees, flags and projection')
  await db.query(read('draft.sql'))
  const promote=(client,id,fixes={},confirmed=true)=>one(client,'select arch_test.simulate($1,$2,$3) v',[id,fixes,confirmed])
  const state=async()=>one(db,`select jsonb_build_array((select count(*) from orders),
    (select count(*) from order_items),(select count(*) from tofsy_pilot_private.imports),
    (select (value->>'next')::int from settings),(select count(*) from payments),
    (select count(*) from production_tasks),(select count(*) from tofsy_pilot_private.permits)) v`)
  const initial=await state()
  const fixes={height0:'2.55',price0:'0'}
  for(const u of [2,3,4,5]){
    await as(c,u);await assert.rejects(promote(c,'9480',fixes),/admin required/)
  }
  await as(c,1)
  assert.equal(await promote(c,'9481'),uuid(1))
  await assert.rejects(promote(c,'9480',fixes,false),/confirmation required/)
  await assert.rejects(promote(c,'9480'),/required item fields/)
  await assert.rejects(promote(c,'9480',{height0:'0',price0:'5'}),/required item fields/)
  await assert.rejects(promote(c,'9482',{price0:'-1'}),/required item fields/)
  await db.query("alter table tofsy_pilot_private.imports add constraint fault check(external_id <> '008')")
  await assert.rejects(promote(c,'008',fixes),{code:'23514'})
  assert.deepEqual(await state(),initial)
  const second=await connect()
  await as(second,1)
  await c.query('begin')
  const firstId=await promote(c,'9480',fixes)
  const other=promote(second,'9480',fixes)
  try {
    let waiting=false
    for(let k=0;k<100 && !waiting;k++){
      waiting=await one(db,'select exists(select from pg_locks where pid=$1 and not granted) v',[second.processID])
      if(!waiting)await new Promise(r=>setTimeout(r,10))
    }
    assert(waiting,'second transaction must block on source key')
  } finally { await c.query('commit') }
  assert.equal(await other,firstId)
  assert.equal(await promote(c,'9480',fixes),firstId)
  assert.equal((await lookup(c,'9480')).order_number,9900)
  assert.equal((await lookup(c,'9480')).archived,true)
  assert.deepEqual(await state(),[4,1,3,9901,0,0,3])
  await promote(c,'9482',{price0:'1000'})
  assert.deepEqual(await state(),[5,2,4,9902,0,0,4])
  assert.equal(await one(db,"select bool_and(o.status='draft' and not o.payment_approved and not i.for_execution) v from orders o join order_items i on o.id=i.order_id"),true)
  assert.equal(await one(db,"select bool_and(mode='closed') v from tofsy_pilot_private.permits"),true)
  assert.deepEqual(await source(),before)
  console.log('PASS draft simulation: admin, confirmation, corrections, concurrent sessions blocked and reused one ID, retry, rollback after allocation, no payments/tasks, preserved Y/Z')

  await db.query(review('rollback'))
  assert.equal('reported_installation' in await lookup(c,'9480'),false)
  await assert.rejects(numbers(c),{code:'42883'})
  assert.deepEqual(await source(),before)
  console.log('PASS rollback, unchanged archive')
}
main().catch(e=>{console.error(e.message,e.stderr?.toString(),e.where,e.position);if(fs.existsSync(path.join(dir,'log')))console.error(readLog());process.exitCode=1})
.finally(async()=>{
  await Promise.all(clients.map(c=>c.end()))
  if(started||fs.existsSync(path.join(dir,'db','postmaster.pid')))cmd('pg_ctl',['stop','-D',path.join(dir,'db'),'-m','fast','-w'])
  if(path.dirname(dir)===path.resolve(os.tmpdir()) && path.basename(dir).startsWith('arch-test-'))fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200})
})
function readLog(){return fs.readFileSync(path.join(dir,'log'),'utf8').slice(-500)}
