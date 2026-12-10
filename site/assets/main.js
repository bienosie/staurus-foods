const buyerCommodity=new URLSearchParams(window.location.search).get('commodity');
const buyerSelect=document.querySelector('#buyer-form select[name="commodity"]');
if(buyerCommodity&&buyerSelect){
  const commodityLabels={hibiscus:'Dried hibiscus flowers',cashew:'Raw cashew nuts',cocoa:'Cocoa beans',sesame:'Sesame seeds',soya:'Soya beans'};
  if(commodityLabels[buyerCommodity]) buyerSelect.value=commodityLabels[buyerCommodity];
}
document.getElementById('menu')?.addEventListener('click',()=>{
  const nav=document.getElementById('navlinks');
  nav.classList.toggle('show');
  document.getElementById('menu').setAttribute('aria-expanded',nav.classList.contains('show'));
});
const buyerForm=document.getElementById('buyer-form');
if(buyerForm){
  const key='sf-buyer-pending-v1';
  const status=document.getElementById('form-status');
  const timestamp=buyerForm.querySelector('[name="submitted_at"]');
  let busy=false, pending=null, storageAvailable=true;
  const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  try{
    const saved=sessionStorage.getItem(key);
    if(saved){
      pending=JSON.parse(saved);
      if(!uuid.test(pending?.id)||!/^[0-9a-f]{64}$/.test(pending?.hash)||pending.uncertain!==true) throw new Error('Invalid receipt');
    }
  }catch{storageAvailable=false;}
  if(!storageAvailable) status.textContent='The browser cannot safely retain your enquiry reference. Please contact info@staurusfoods.com before submitting.';
  else if(pending) status.textContent=`An earlier enquiry is unconfirmed. Re-enter the same details to retry, or contact info@staurusfoods.com with reference ${pending.id}. Your answers are not saved in this browser.`;
  if(timestamp) timestamp.value=String(Math.floor(Date.now()/1000));
  buyerForm.addEventListener('submit', async (event)=>{
    event.preventDefault();
    if(busy||!buyerForm.reportValidity()) return;
    const body=new URLSearchParams(new FormData(buyerForm));
    const campaign=new URLSearchParams(window.location.search);
    ['utm_source','utm_medium','utm_campaign','utm_content','utm_term'].forEach(name=>{
      if(campaign.has(name)) body.set(name,campaign.get(name).slice(0,150));
    });
    if(body.get('website')) return;
    busy=true;
    const controls=Array.from(buyerForm.elements).map(element=>[element,element.disabled]);
    controls.forEach(([element])=>{element.disabled=true;});
    status.setAttribute('aria-live','polite');
    const wasUncertain=Boolean(pending);
    try{
      if(!storageAvailable) throw new Error('The browser cannot safely retain your enquiry reference. Please contact info@staurusfoods.com before submitting.');
      const canonical=new URLSearchParams(body);
      canonical.delete('submitted_at');
      canonical.delete('request_id');
      canonical.sort();
      const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical.toString())))).map(x=>x.toString(16).padStart(2,'0')).join('');
      if(pending&&pending.hash!==hash) throw new Error(`An earlier enquiry is unconfirmed. Retry its original details or contact info@staurusfoods.com with reference ${pending.id} before changing them.`);
      const attempt=pending||{id:crypto.randomUUID(),hash,uncertain:true};
      // Persist only a random reference and fingerprint, never the buyer's answers.
      const saved=JSON.stringify(attempt);
      sessionStorage.setItem(key,saved);
      if(sessionStorage.getItem(key)!==saved) throw new Error('The browser cannot retain your enquiry reference. Please contact info@staurusfoods.com.');
      pending=attempt;
      body.set('request_id',pending.id);
      status.textContent='Sending your enquiry securely...';
      const response=await fetch('api/enquiry.php',{
        method:'POST',
        headers:{'Content-Type':'application/x-www-form-urlencoded'},
        body:body.toString(),
        credentials:'same-origin',
        cache:'no-store',
        redirect:'error',
        signal:AbortSignal.timeout(15000)
      });
      const result=await response.json();
      // An omitted reference is supported only for the existing email-only endpoint.
      if(response.ok&&result.success===true&&(result.reference===undefined||result.reference===pending.id)){
        status.textContent=result.message+(result.reference?` Your reference: ${result.reference}`:'');
        sessionStorage.removeItem(key);
        pending=null;
        buyerForm.reset();
        if(timestamp) timestamp.value=String(Math.floor(Date.now()/1000));
      }else{
        // A rejection must never erase a reference from an earlier uncertain attempt.
        if(!wasUncertain&&[400,403,413,415,429].includes(response.status)){
          sessionStorage.removeItem(key);
          pending=null;
        }
        throw new Error(result.message||'Receipt is unconfirmed. Please retry the same details.');
      }
    }catch(err){
      const message=['TypeError','TimeoutError','AbortError'].includes(err?.name)
        ? 'The enquiry could not be confirmed. Please retry the same details.'
        : (err?.message||'Unable to submit the enquiry.');
      status.textContent=message+(pending?` Reference: ${pending.id}. Contact info@staurusfoods.com with this reference if you need help.`:'');
    }finally{
      controls.forEach(([element,disabled])=>{element.disabled=disabled;});
      busy=false;
    }
  });
}
