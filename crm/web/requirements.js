// A staff record of demand, not a qualification, matching or payment decision.
export const requirementFields = [
  ['intended_use', 'Intended use'], ['grade', 'Grade or form'],
  ['quantity', 'Quantity per order'], ['quantity_unit', 'Quantity unit'],
  ['frequency', 'Order frequency'], ['destination_country', 'Shipment destination country'],
  ['destination_port', 'Delivery port or place'], ['delivery_from', 'Earliest delivery date'],
  ['delivery_to', 'Latest delivery date'], ['packaging', 'Packaging'],
  ['mandatory_specification', 'Mandatory specification, including thresholds and units'],
  ['preferences', 'Preferences'], ['documents', 'Required documents'],
  ['payment_discussion', 'Payment discussion notes'],
];
const requiredForReview = ['intended_use','grade','quantity','quantity_unit','frequency','destination_country','destination_port','delivery_to','packaging','mandatory_specification','documents'];
export function missingRequirements(details) {
  return requirementFields.filter(([key]) => requiredForReview.includes(key) && !String(details[key] || '').trim()).map(([,label]) => label);
}
export function mountRequirements({api, run, refreshAccess, editor, notify, reloadEnquiry}) {
  const $ = id => document.getElementById(id), root = $('buyer-requirements');
  const el = (tag,text) => { const node=document.createElement(tag); if(text!==undefined) node.textContent=text; return node; };
  let generation=0, enquiry=null, current=null;
  const heading=el('h3','Buyer requirements'), summary=el('p'), facts=el('div'), history=el('div'), form=el('form');
  form.id='requirement-form'; form.setAttribute('data-editor','');
  const fields={};
  const choices={quantity_unit:[['','To confirm'],['kg','kg'],['tonne','Metric tonne']],frequency:[['','To confirm'],['one_off','One-off'],['weekly','Weekly'],['monthly','Monthly'],['quarterly','Quarterly'],['annual','Annual'],['other','Other, explain in preferences']]};
  for(const [name,label] of [...requirementFields,['source_reference','Source reference, such as dated call or buyer specification'],['checked_on','Date discussed or checked'],['next_action','Next action and responsible person'],['next_action_at','Follow-up date and time (your local time)']]) {
    const wrapper=el('label',label);
    const node=el(choices[name]?'select':['mandatory_specification','preferences','documents','payment_discussion','next_action'].includes(name)?'textarea':'input');
    node.name=name; node.maxLength=name==='source_reference'?1000:2000;
    if(choices[name]) for(const [value,text] of choices[name]) {const o=el('option',text);o.value=value;node.append(o);}
    else if(name==='quantity') {node.type='number';node.min='0.001';node.max='999999999.999';node.step='0.001';}
    else if(name==='checked_on'||name.startsWith('delivery_')) node.type='date';
    else if(name==='next_action_at') node.type='datetime-local';
    if(['source_reference','checked_on','next_action','next_action_at'].includes(name)) node.required=true;
    wrapper.append(node);form.append(wrapper);fields[name]=node;
  }
  const save=el('button','Save requirements and follow-up');save.type='submit';form.append(save);
  form.prepend(el('p','The date below is the current pipeline follow-up. Saving requirements updates it; history preserves earlier dates.'));
  root.append(heading,el('p','Leave unknown details blank. Mandatory requirements are separate from preferences. Payment terms stay manual; recording demand does not verify the buyer.'),summary,facts,form,history);
  function reset() { generation++;enquiry=null;current=null;summary.textContent='';facts.replaceChildren();history.replaceChildren();form.reset();root.hidden=true; }
  function permissions() {form.hidden=!editor();}
  async function open(row) {
    reset(); const turn=generation; enquiry=row;
    const found=await api.request(`/rest/v1/sf_buyer_requirements?enquiry_id=eq.${row.id}&limit=1`);
    if(turn!==generation)return;
    current=found[0]||null;
    const changes=current?await api.request(`/rest/v1/sf_buyer_requirement_history?requirement_id=eq.${current.id}&order=version.desc&limit=20`):[];
    if(turn!==generation)return;
    const details=current?.details||{};
    for(const [key] of requirementFields) fields[key].value=details[key]||'';
    for(const key of ['source_reference','checked_on','next_action']) fields[key].value=current?.[key]||'';
    // The enquiry is authoritative for the current follow-up. Requirement
    // history preserves the date recorded then, even if the pipeline later changes it.
    const follow=row.next_action_at;
    if(follow) {const date=new Date(follow);fields.next_action_at.value=new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16);}
    const missing=missingRequirements(details);
    summary.textContent=current?`Version ${current.version}. ${missing.length?'To establish: '+missing.join('; '):'Core fields recorded. Staff still need to assess the specification and buyer evidence.'}`:'No structured requirements recorded. Original enquiry remains above.';
    facts.replaceChildren(...requirementFields.map(([key,label])=>el('p',`${label}: ${details[key]||'To confirm'}`)));
    if(current) facts.append(el('p',`Source: ${current.source_reference} · Checked: ${current.checked_on}`),el('p',`Action recorded with this requirement version: ${current.next_action} · ${new Date(current.next_action_at).toLocaleString('en-GB')}`));
    history.replaceChildren(el('h4','Requirement history (most recent 20 versions)'));
    for(const change of changes) {
      const item=el('details'), snap=change.snapshot;
      item.append(el('summary',`Version ${change.version} · ${new Date(change.created_at).toLocaleString('en-GB')}`));
      item.append(el('p',`Recorded by staff ID: ${change.actor_id}`),el('p',`Source: ${snap.source_reference} · Checked: ${snap.checked_on}`));
      for(const [key,label] of requirementFields)item.append(el('p',`${label}: ${snap.details[key]||'To confirm'}`));
      item.append(el('p',`Next action: ${snap.next_action} · ${new Date(snap.next_action_at).toLocaleString('en-GB')}`));history.append(item);
    }
    permissions();root.hidden=false;
  }
  form.addEventListener('submit',event=>{
    event.preventDefault();run(event.submitter,async()=>{
      if(!enquiry)return;
      const turn=generation, row=enquiry, version=current?.version||0;
      if(!(await refreshAccess())||turn!==generation)return;
      if(!editor())throw new Error('Your account does not have permission for this action.');
      const details=Object.fromEntries(requirementFields.map(([key])=>[key,fields[key].value.trim()]));
      if(Boolean(details.quantity)!==Boolean(details.quantity_unit))throw new Error('Record quantity and unit together, or leave both blank.');
      if(details.delivery_from&&details.delivery_to&&details.delivery_from>details.delivery_to)throw new Error('The delivery end date must not precede the start date.');
      await api.rpc('sf_save_buyer_requirement',{
        p_enquiry_id:row.id,p_enquiry_version:row.version,p_version:version,p_details:details,
        p_source_reference:fields.source_reference.value.trim(),p_checked_on:fields.checked_on.value,
        p_next_action:fields.next_action.value.trim(),p_next_action_at:new Date(fields.next_action_at.value).toISOString(),
      });
      if(turn!==generation)return;
      await reloadEnquiry(row.id);notify('Buyer requirements and follow-up saved. Payment arrangements remain manual.');
    });
  });
  return {open,reset,permissions};
}
