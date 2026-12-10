// Browser-only synthetic task fixture. Never packaged into a hosted release.
export function installTaskFixture(target){
 const staff=[{user_id:'00000000-0000-4000-8000-000000000001',business_email:'owner@example.invalid',is_me:true},{user_id:'00000000-0000-4000-8000-000000000002',business_email:'colleague@example.invalid',is_me:false}];let task=null;const history=[];const fallback=target.fetch;
 target.fetch=async(url,options={})=>{let result;
  if(url.includes('/rpc/sf_access_role'))result='admin';
  else if(url.includes('/rpc/sf_task_colleagues'))result=staff;
  else if(url.includes('/sf_staff_tasks?'))result=task?[task]:[];
  else if(url.includes('/sf_staff_task_history?'))result=[...history].reverse();
  else if(url.includes('/rpc/sf_create_staff_task')){const p=JSON.parse(options.body);task={id:'00000000-0000-4000-8000-000000000091',title:p.p_title,assigned_to:p.p_assignee,due_on:p.p_due_on,repeat_months:p.p_repeat,assignment_note:p.p_note,subject_type:p.p_subject_type,subject_id:p.p_subject_id,status:'open',version:1};result=task.id;history.push({version:1,snapshot:structuredClone(task),actor_id:staff[0].user_id,created_at:new Date().toISOString()});}
  else if(url.includes('/rpc/sf_progress_staff_task')){const p=JSON.parse(options.body);if(p.p_version!==task.version)return new Response(JSON.stringify({code:'PT409'}),{status:409});task.version++;task.status=p.p_status==='completed'&&task.repeat_months===3?'open':p.p_status;task.progress_note=p.p_note;if(p.p_status==='completed'){task.last_completed_at=new Date().toISOString();task.due_on='2027-03-10';}history.push({version:task.version,snapshot:structuredClone(task),actor_id:staff[0].user_id,created_at:new Date().toISOString()});return new Response(null,{status:204});}
  else return fallback(url,options);
  return new Response(JSON.stringify(result),{status:200});
 };
}
