const sample = JSON.parse(document.querySelector('#sample').textContent)
const uid=n=>String(n).padStart(32,'0').replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/,'$1-$2-$3-$4-$5')
const makeOrder=(id,num,name)=>({id:uid(id),order_number:num,customer_name_snapshot:name,phone_snapshot:'',address_snapshot:'כתובת לדוגמה',created_at:'2026-12-13',order_items:[],payments:[],status:'draft',payment_approved:false,final_total:0,installation_fee:0,discount:0,items_total:0})
let rows=[makeOrder(1,9100,'לקוח לדוגמה'),makeOrder(3,9110,'הזמנה מקומית')]
let numbers={[uid(1)]:'9481',[uid(2)]:'09481'}
let url=new URL('https://preview.invalid/orders'),role='admin',req=[],rev=0,offline=false
const client={
  rpc:async(name,args)=>{
    req.push([name,args])
    if(offline)return {error:'offline'}
    if(name==='tofsy_order_numbers')return {data:Object.fromEntries(args.p_order_ids.filter(id=>id in numbers).map(id=>[id,numbers[id]]))}
    if(name!=='lookup_tofsy_order')throw Error('unexpected rpc')
    const row=sample[args.p_external_id]
    if(!row||args.p_details)return {data:row||null}
    const {external_id,order_id,order_number,source_date,archived}=row
    return {data:{external_id,order_id,order_number,source_date,archived}}
  },
  from(name){return {select(){return this},order:async()=>({data:rows}),eq(k,v){this.val=v;return this},single:async function(){return {data:rows.find(o=>o.id===this.val)}},maybeSingle:async()=>({data:null})}}
}
function go(to){url=new URL(to,'https://preview.invalid');rev++;redraw();window.scrollTo(0,0)}
const link=({to,children,...attrs})=>React.createElement('a',{...attrs,href:'#',onClick:e=>{e.preventDefault();if(to.startsWith('/orders')&&!to.includes('new'))go(to)}},children)
const router={Link:link,useParams:()=>({externalId:url.pathname.split('/').at(-1),id:url.pathname.split('/').at(-1)}),useNavigate:()=>go,
 useSearchParams:()=>[url.searchParams,p=>{url.search=p.toString();redraw()}]}
const modules={'./printOrder':{buildFormFromOrder:()=>({})},'react':React,'react-router-dom':router,'lucide-react':lucide,
 '../../lib/auth':{useAuth:()=>({session:{user:{id:'u'}},profile:{id:'u',role,is_active:true}})},
 '../../lib/featureFlags':{useFeature:()=>true},'../../lib/supabase':{supabase:client},
 '../../lib/useItemDeepLink':{useItemDeepLink:()=>{}},'./OrderActions':{default:()=>null}}
const emptyModule={default:()=>null}
