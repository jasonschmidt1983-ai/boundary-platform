export function itineraryArgs(workspace,editing,form){
 const whole=!!form.whole_team;
 return {p_workspace:workspace,p_itinerary:editing?.id||null,p_expected_updated_at:editing?.updated_at||null,p_title:String(form.title||'').trim(),p_departure:String(form.departure_location||'').trim()||null,p_arrival:String(form.arrival_location||'').trim()||null,p_notes:String(form.notes||'').trim()||null,p_whole_team:whole,p_members:whole?[]:[...new Set(form.members||[])],p_competition:form.competition_id||null};
}
