// The standalone setup/reconnect/install pages use the same cached font URLs
// as the App bundle. A missing font never reveals a system-font replacement.
(() => {
 const root=document.documentElement
 let retry
 async function prepare(){
  root.dataset.appFonts='loading'
  let timer
  try{
   const faces=await Promise.race([
    Promise.all([document.fonts.load('400 16px "LXGW WenKai GB"','生日快乐Aa22'),document.fonts.load('600 16px "LXGW WenKai GB"','生日快乐Aa22')]),
    new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('font-timeout')),20000)})
   ])
   if(faces.some(items=>!items.length))throw Error('font-missing')
   root.dataset.appFonts='ready'
   retry?.remove()
  }catch{
   root.dataset.appFonts='error'
   retry=document.createElement('button')
   retry.type='button';retry.className='app-font-retry';retry.title='字体准备未完成，点击重试';retry.setAttribute('aria-label','重新加载字体')
   retry.innerHTML='<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.6 8a7 7 0 0 1 11.5-2L20 9M4 15l2.9 3A7 7 0 0 0 18.4 16"/></svg>'
   retry.addEventListener('click',()=>location.reload())
   document.body.append(retry)
  }finally{clearTimeout(timer)}
 }
 void prepare()
})()
