// Synthetic staff browser fixture only, excluded from deployable assets.
export function installBuyerApplicationFixture(target){
  const state={writes:[],stale:false,history:[],rows:[{
    id:'00000000-0000-4000-8000-000000000081',request_id:'00000000-0000-4000-8000-000000000082',
    payload:{name:'TEST <img src=x>',company:'SYNTHETIC BUYER APPLICATION',email:'buyer@example.invalid',destination:'Test destination',commodity:'Dried hibiscus flowers',quantity:'To confirm',type:'Sample request',requirements:'TEST ONLY <img src=x>',source:'buyer-website',utm:{utm_source:'synthetic-browser'},privacy_confirmation:'Accepted',privacy_version:'2026-12-10'},
    status:'submitted',version:1,review_note:'',next_action:'Establish contact',next_action_at:'2027-01-10T12:00:00Z',created_at:'2026-12-10T12:00:00Z',enquiry_id:null,identity_check:{}
  }]};
  const fallback=target.fetch;
  target.fetch=async(url,options={})=>{
    let result;
    if(url.includes('/sf_buyer_applications?'))result=state.rows;
    else if(url.includes('/sf_buyer_application_history?'))result=state.history;
    else if(url.includes('/rpc/sf_find_supplier_organisations')&&JSON.parse(options.body).p_search.includes('BUYER'))result=[{id:'00000000-0000-4000-8000-000000000083',legal_name:'SYNTHETIC BUYER LEGAL COMPANY',country:'Test company country'}];
    else if(url.includes('/sf_contacts?organisation_id=eq.00000000-0000-4000-8000-000000000083'))result=[{id:'00000000-0000-4000-8000-000000000084',name:'TEST CHECKED CONTACT',business_email:'buyer@example.invalid'}];
    else if(url.includes('/rpc/sf_review_buyer_application')||url.includes('/rpc/sf_convert_buyer_application')){
      const p=JSON.parse(options.body),r=state.rows[0];state.writes.push(p);
      if(state.stale||p.p_version!==r.version)return new Response(JSON.stringify({code:'PT409'}),{status:409});
      r.version++;r.review_note=p.p_note;r.next_action=p.p_next_action;r.next_action_at=p.p_next_action_at;
      if(url.includes('/rpc/sf_review_buyer_application'))r.status=p.p_status;
      else{r.status='converted';r.enquiry_id='00000000-0000-4000-8000-000000000085';r.identity_check={legal_name:p.p_legal_name,country:p.p_country};result=r.enquiry_id;}
      state.history.unshift({version:r.version,snapshot:structuredClone(r),actor_id:'synthetic-staff',created_at:'2026-12-10T13:00:00Z'});
      if(result===undefined)return new Response(null,{status:204});
    }else return fallback(url,options);
    return new Response(JSON.stringify(result),{status:200,headers:{'Content-Type':'application/json'}});
  };
  return state;
}
