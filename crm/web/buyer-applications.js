// Original public claims remain immutable. Only staff reconcile company/contact identity.
export function mountBuyerApplications({api,run,refreshAccess,editor,notify}){
  const $=id=>document.getElementById(id),root=$('buyer-applications-pane');
  const node=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n;};
  let generation=0,identityGeneration=0,rows=[],offset=0,selected=null,picked=null,contact=null;
  root.innerHTML=`<div class="toolbar"><h2>Buyer enquiries awaiting review</h2><button id="buyer-applications-refresh" class="secondary">Refresh buyer enquiries</button></div>
    <p>These details are claims awaiting review. Establish contact and check business identity before adding an enquiry to the buyer desk. This does not approve credit, payment or procurement.</p>
    <label>Search loaded enquiries<input id="buyer-applications-search" type="search"></label><p id="buyer-applications-summary"></p><div id="buyer-applications-list"></div><button id="buyer-applications-more" class="secondary" hidden>Load older enquiries</button>
    <section id="buyer-application-detail" class="card" hidden><h3 id="buyer-application-title"></h3><p id="buyer-application-facts" class="prewrap"></p><div id="buyer-application-history"></div>
    <form id="buyer-application-review" data-editor><h3>Record contact and review</h3>
      <label>Review state<select name="status"><option value="contacting">Contacting</option><option value="awaiting_details">Awaiting details</option><option value="closed">Closed</option></select></label>
      <label>Checks and review notes<textarea name="note" maxlength="2000" required></textarea></label>
      <label>Next action<input name="next_action" maxlength="2000" required></label>
      <label>Follow-up date and time<input name="next_action_at" type="datetime-local" required></label>
      <button type="submit">Save buyer review</button></form>
    <form id="buyer-application-convert" data-editor><h3>Reconcile identity and add to buyer desk</h3>
      <p>Save a contact review first. Search existing companies and select deliberately. The destination country is not the company's registered country. The saved next action and follow-up will carry into the buyer desk.</p>
      <label>Search company names<input id="buyer-application-company-search" maxlength="200" required></label>
      <button id="buyer-application-lookup" type="button" class="secondary">Check existing companies</button><div id="buyer-application-candidates"></div>
      <label>Company legal name checked by staff<input name="legal_name" maxlength="500" required></label>
      <label>Company country checked by staff<input name="country" maxlength="120" required></label>
      <div id="buyer-application-contacts"></div>
      <label>Identity and contact checks, evidence source and limitations<textarea name="identity_note" maxlength="2000" required></textarea></label>
      <label class="check"><input name="confirmed" type="checkbox" required>I have established contact and checked the selected company and contact identity. This is not credit or payment approval.</label>
      <button id="buyer-application-create" type="submit">Add enquiry to buyer desk</button></form></section>`;
  function clearIdentity(){
    identityGeneration++;picked=null;contact=null;
    $('buyer-application-convert').reset();
    for(const n of ['legal_name','country'])$('buyer-application-convert').elements[n].readOnly=false;
    $('buyer-application-candidates').replaceChildren();$('buyer-application-contacts').replaceChildren();
  }
  function permissions(){
    if(!editor()){clearIdentity();$('buyer-application-review').reset();}
    root.querySelectorAll('[data-editor]').forEach(n=>{n.hidden=!editor()||selected?.status==='converted';});
    $('buyer-application-create').disabled=!editor()||!selected||!['contacting','awaiting_details'].includes(selected.status)||!picked||!contact;
  }
  function clearDetail(){
    selected=null;clearIdentity();$('buyer-application-detail').hidden=true;
    for(const id of ['buyer-application-title','buyer-application-facts','buyer-application-history'])$(id).replaceChildren();
    $('buyer-application-review').reset();
  }
  function reset(){
    generation++;rows=[];offset=0;clearDetail();root.hidden=true;
    $('buyer-applications-list').replaceChildren();$('buyer-applications-summary').textContent='';$('buyer-applications-search').value='';
    $('show-buyer-applications').setAttribute('aria-pressed','false');
  }
  function render(){
    const q=$('buyer-applications-search').value.trim().toLowerCase();
    const shown=rows.filter(r=>[r.request_id,r.payload.company,r.payload.name,r.payload.email,r.payload.commodity,r.status].join(' ').toLowerCase().includes(q));
    $('buyer-applications-summary').textContent=`${shown.length} shown from ${rows.length} loaded enquiries. Search and counts cover loaded records only.`;
    $('buyer-applications-list').replaceChildren();
    for(const r of shown){
      const box=node('article','');box.className='record';
      box.append(node('h3',r.payload.company),node('p',`${r.payload.commodity} · ${r.status} · ${r.next_action} · ${new Date(r.next_action_at).toLocaleString('en-GB')}`));
      const b=node('button','Review buyer enquiry');b.className='secondary';b.addEventListener('click',()=>run(b,()=>open(r.id)));box.append(b);$('buyer-applications-list').append(box);
    }
  }
  async function load(append=false){
    const g=++generation;clearDetail();if(!(await refreshAccess())||g!==generation)return;
    const page=append?offset:0;
    const data=await api.request(`/rest/v1/sf_buyer_applications?select=*&order=created_at.desc,id.desc&limit=100&offset=${page}`);
    if(g!==generation)return;rows=append?[...rows,...data]:data;offset=page+data.length;render();$('buyer-applications-more').hidden=data.length<100;
  }
  async function open(id){
    const g=++generation;if(!(await refreshAccess())||g!==generation)return;
    const [data,history]=await Promise.all([
      api.request(`/rest/v1/sf_buyer_applications?id=eq.${encodeURIComponent(id)}&select=*`),
      api.request(`/rest/v1/sf_buyer_application_history?application_id=eq.${encodeURIComponent(id)}&select=*&order=version.desc&limit=100`)
    ]);
    if(g!==generation)return;clearDetail();selected=data[0];if(!selected)throw new Error('Buyer enquiry unavailable. Refresh the queue.');
    const p=selected.payload;
    $('buyer-application-title').textContent=p.company;
    $('buyer-application-facts').textContent=[`Reference: ${selected.request_id}`,`State: ${selected.status}`,`Contact: ${p.name} · ${p.email}`,`Destination: ${p.destination} (company country must be checked separately)`,`Commodity: ${p.commodity} · Quantity: ${p.quantity}`,`Enquiry type: ${p.type}`,`Requirements: ${p.requirements}`,`Source: ${p.source} · Campaign: ${JSON.stringify(p.utm)}`,`Privacy acknowledgement: ${p.privacy_confirmation} · Notice: ${p.privacy_version}`,`Received: ${new Date(selected.created_at).toLocaleString('en-GB')}`,selected.enquiry_id?`Buyer desk reference: ${selected.enquiry_id}. Open Buyer desk and refresh to follow up.`:'',selected.identity_check?.legal_name?`Staff-selected identity: ${selected.identity_check.legal_name} · ${selected.identity_check.country}`:''].join('\n');
    $('buyer-application-history').append(node('h4','Review history (most recent 100)'));
    for(const h of history)$('buyer-application-history').append(node('p',`Version ${h.version} · ${new Date(h.created_at).toLocaleString('en-GB')} · ${h.snapshot.status} · ${h.snapshot.review_note||'Enquiry received'} · Reviewer: ${h.actor_id||'Server intake'}`));
    const f=$('buyer-application-review');
    f.elements.status.value=['contacting','awaiting_details','closed'].includes(selected.status)?selected.status:'contacting';
    f.elements.note.value=selected.review_note;f.elements.next_action.value=selected.next_action;
    const d=new Date(selected.next_action_at);f.elements.next_action_at.value=new Date(d-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
    $('buyer-application-company-search').value=p.company.slice(0,200);
    $('buyer-application-convert').elements.legal_name.value=p.company;
    $('buyer-application-detail').hidden=false;permissions();
  }
  async function reload(id,g){
    if(g!==generation)return false;await load();if(g+1!==generation)return false;await open(id);return true;
  }
  $('buyer-application-review').addEventListener('submit',event=>{
    event.preventDefault();const b=event.submitter||event.target.querySelector('button');if(b.disabled)return;
    run(b,async()=>{
      const g=generation,id=selected?.id;if(!id||!event.target.reportValidity()||!(await refreshAccess())||!editor()||g!==generation)return;
      const f=event.target.elements;
      await api.rpc('sf_review_buyer_application',{p_id:id,p_version:selected.version,p_status:f.status.value,p_note:f.note.value,p_next_action:f.next_action.value,p_next_action_at:new Date(f.next_action_at.value).toISOString()});
      if(await reload(id,g))notify('Buyer review saved. No counterparty or payment approval has been granted.');
    });
  });
  $('buyer-application-lookup').addEventListener('click',()=>run($('buyer-application-lookup'),async()=>{
    const g=generation;if(!selected||!(await refreshAccess())||!editor()||g!==generation)return;
    const search=$('buyer-application-company-search').value.trim();if(!search)throw new Error('Enter a company name to search.');
    const ig=++identityGeneration;picked=null;contact=null;permissions();
    $('buyer-application-candidates').replaceChildren();$('buyer-application-contacts').replaceChildren();
    const found=await api.rpc('sf_find_supplier_organisations',{p_search:search});
    if(g!==generation||ig!==identityGeneration)return;
    $('buyer-application-candidates').append(node('p','Similar names are not proof of identity. Check the legal name and company country.'));
    function choice(org){
      const b=node('button',org?`Select company: ${org.legal_name} · ${org.country}`:'Create a distinct company identity');b.type='button';b.className='secondary';
      b.addEventListener('click',()=>run(b,async()=>{
        if(g!==generation||!(await refreshAccess())||!editor()||g!==generation)return;
        const selectedIdentity=++identityGeneration;picked=org||{id:null};contact=null;
        const form=$('buyer-application-convert');form.elements.confirmed.checked=false;
        form.elements.legal_name.value=org?.legal_name||selected.payload.company;form.elements.country.value=org?.country||'';
        for(const n of ['legal_name','country'])form.elements[n].readOnly=Boolean(org);
        $('buyer-application-contacts').replaceChildren();permissions();
        if(!org){contact={id:null};$('buyer-application-contacts').append(node('p','A new contact will be created from the original enquiry.'));permissions();return;}
        const contacts=await api.request(`/rest/v1/sf_contacts?organisation_id=eq.${encodeURIComponent(org.id)}&business_email=eq.${encodeURIComponent(selected.payload.email.trim().toLowerCase())}&select=id,name,business_email&limit=100`);
        if(g!==generation||selectedIdentity!==identityGeneration)return;
        const chooseContact=(person)=>{
          const cb=node('button',person?`Use checked contact: ${person.name} · ${person.business_email}`:'Create a new contact from this enquiry');cb.type='button';cb.className='secondary';
          cb.addEventListener('click',()=>{if(g!==generation||selectedIdentity!==identityGeneration||!editor())return;contact=person||{id:null};form.elements.confirmed.checked=false;$('buyer-application-contacts').append(node('p',`Selected contact: ${person?.name||selected.payload.name}`));permissions();});
          $('buyer-application-contacts').append(cb);
        };
        if(contacts.length)contacts.forEach(chooseContact);else chooseContact(null);
      }));
      $('buyer-application-candidates').append(b);
    }
    choice(null);for(const org of found)choice(org);
  }));
  $('buyer-application-convert').addEventListener('submit',event=>{
    event.preventDefault();const b=$('buyer-application-create');if(b.disabled)return;
    run(b,async()=>{
      const g=generation,id=selected?.id;if(!id||!event.target.reportValidity()||!(await refreshAccess())||!editor()||g!==generation)return;
      if(!picked||!contact||!event.target.elements.confirmed.checked)throw new Error('Select and check the company and contact first.');
      const f=event.target.elements;
      const result=await api.rpc('sf_convert_buyer_application',{p_id:id,p_version:selected.version,p_organisation_id:picked.id,p_legal_name:f.legal_name.value,p_country:f.country.value,p_contact_id:contact.id,p_identity_confirmed:f.confirmed.checked,p_note:f.identity_note.value,p_next_action:selected.next_action,p_next_action_at:selected.next_action_at});
      if(await reload(id,g))notify(`Enquiry added to Buyer desk: ${result}. Refresh that desk to follow up. Payment arrangements remain manual.`);
    });
  });
  $('buyer-applications-refresh').addEventListener('click',()=>run($('buyer-applications-refresh'),()=>load()));
  $('buyer-applications-more').addEventListener('click',()=>run($('buyer-applications-more'),()=>load(true)));
  $('buyer-applications-search').addEventListener('input',render);
  $('show-buyer-applications').addEventListener('click',()=>run($('show-buyer-applications'),async()=>{
    root.hidden=false;for(const id of ['buyer-pane','supplier-pane','applications-pane'])$(id).hidden=true;
    for(const id of ['show-buyers','show-suppliers','show-applications','show-tasks'])$(id).setAttribute('aria-pressed','false');
    $('show-buyer-applications').setAttribute('aria-pressed','true');await load();
  }));
  for(const id of ['show-buyers','show-suppliers','show-applications','show-tasks'])$(id).addEventListener('click',()=>{generation++;clearDetail();root.hidden=true;$('show-buyer-applications').setAttribute('aria-pressed','false');});
  return {reset,permissions,taskContext:()=>selected?{subject_type:'buyer_application',subject_id:selected.id,label:selected.payload.company}:null};
}
