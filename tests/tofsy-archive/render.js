const root=ReactDOM.createRoot(document.querySelector('main'))
function redraw(){
 const type=url.pathname.includes('/archive/')?'ArchiveOrderPage':url.pathname==='/orders'?'OrdersList':'OrderDetail'
 root.render(React.createElement(modules['./'+type].default,{key:rev}))
 document.querySelectorAll('[data-url]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.url===url.pathname+url.search)))
}
document.querySelectorAll('[data-url]').forEach(b=>b.onclick=()=>go(b.dataset.url))
document.addEventListener('click',e=>{
 if(url.pathname.includes('/archive/')||url.pathname==='/orders')return
 const btn=e.target.closest('button')
 if(btn&&!btn.textContent.includes('חזרה')){e.preventDefault();e.stopPropagation()}
},true)
go('/orders/archive/9480')
