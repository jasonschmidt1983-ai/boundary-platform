export function itineraryArgs(workspace,editing,form){
 const whole=!!form.whole_team;
 return {p_workspace:workspace,p_itinerary:editing?.id||null,p_expected_updated_at:editing?.updated_at||null,p_title:String(form.title||'').trim(),p_departure:String(form.departure_location||'').trim()||null,p_arrival:String(form.arrival_location||'').trim()||null,p_notes:String(form.notes||'').trim()||null,p_whole_team:whole,p_members:whole?[]:[...new Set(form.members||[])],p_competition:form.competition_id||null};
}

// Explicit itinerary date takes precedence over the earliest saved travel step for legacy records.
export function itineraryDate(itinerary,items=[]){
 return itinerary.travel_date||items.filter(item=>item.itinerary_id===itinerary.id&&item.item_date).map(item=>item.item_date).sort()[0]||null;
}
export function sortItineraries(itineraries,items=[]){
 return [...itineraries].sort((a,b)=>(itineraryDate(a,items)||'9999-99-99').localeCompare(itineraryDate(b,items)||'9999-99-99')||String(a.title||'').localeCompare(String(b.title||''),'en-AU')||String(a.id).localeCompare(String(b.id)));
}
export function datedItineraryArgs(workspace,editing,form){
 return {...itineraryArgs(workspace,editing,form),p_travel_date:form.travel_date||null};
}
