import { icon } from './icons.js';
export { icon };

export const esc = value => String(value ?? '').replace(/[&<>"']/g,char=>({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
}[char]));
export const br = value => esc(value).replaceAll('\n','<br>');
export const roles = {admin:'Administrator',counselor:'Counselor',parent:'Parent'};
export const route = (...parts) => '#/'+parts.map(encodeURIComponent).join('/');
export const first = name => name.split(' ')[0];
export const initials = name => name.trim().split(/\s+/).slice(0,2).map(part=>part[0]?.toUpperCase()).join('');
export const avatar = (name, index=0, size='') => '<span class="avatar '+size+' tone-'+(index%5)+'" aria-hidden="true">'+esc(initials(name))+'</span>';
export const badge = (label,color='sage') => '<span class="badge '+color+'">'+esc(label)+'</span>';
export const fmt = (value,opts={}) => new Intl.DateTimeFormat('en-US',opts).format(new Date(value));
export const dateText = value => value ? fmt(value.length===10?value+'T12:00:00Z':value,{month:'short',day:'numeric',year:'numeric',...(value.length===10?{timeZone:'UTC'}:{})}) : '';
export const dayText = date => fmt(date,{month:'short',day:'numeric',weekday:'short'});
export const plainDate = () => new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
export const activeLinks = (student,role) => student.links.filter(link=>!link.ended && link.status==='active' && (!role || role===link.role));
export const linkedPeople = links => links.map(link=>link.name).join(', ');

export const navItem = (label,href,glyph,current,count) => '<a class="nav-item'+(current?' selected':'')+'" href="'+href+'"'+(current?' aria-current="page"':'')+'>'+icon(glyph,19)+'<span>'+esc(label)+'</span>'+(count?'<span class="nav-count">'+count+'</span>':'')+'</a>';
export const button = (label,action,glyph='',style='secondary',attrs='') => '<button type="button" class="button '+style+'" data-do="'+action+'" '+attrs+'>'+(glyph?icon(glyph,17):'')+esc(label)+'</button>';
export const linkButton = (label,href,glyph='',style='secondary') => '<a class="button '+style+'" href="'+href+'">'+(glyph?icon(glyph,17):'')+esc(label)+'</a>';
export const iconButton = (label,action,glyph,attrs='') => '<button type="button" class="icon-button" aria-label="'+esc(label)+'" title="'+esc(label)+'" data-do="'+action+'" '+attrs+'>'+icon(glyph,19)+'</button>';
export const empty = (title,detail,glyph='inbox',control='') => '<div class="empty"><span class="tile sage">'+icon(glyph,22)+'</span><strong>'+esc(title)+'</strong><p>'+esc(detail)+'</p>'+control+'</div>';
export const panel = (title,caption,content,control='',glyph='') => '<section class="panel"><div class="panel-head"><div class="panel-title">'+(glyph?'<span class="tile sage small">'+icon(glyph,17)+'</span>':'')+'<div><h2>'+esc(title)+'</h2>'+(caption?'<p>'+esc(caption)+'</p>':'')+'</div></div>'+control+'</div>'+content+'</section>';
export const pageTitle = (title,caption,control='') => '<div class="page-heading"><div><h1>'+esc(title)+'</h1><p>'+esc(caption)+'</p></div>'+control+'</div>';
export const formText = (label,name,options={}) => '<label class="field"><span>'+esc(label)+'</span><input type="'+(options.type||'text')+'" name="'+name+'" value="'+esc(options.value)+'" '+(options.required===false?'':'required ')+'maxlength="'+(options.max||250)+'" '+(options.extra||'')+'></label>';
export const formArea = (label,name,options={}) => '<label class="field"><span>'+esc(label)+'</span><textarea name="'+name+'" rows="'+(options.rows||4)+'" maxlength="'+(options.max||4000)+'" '+(options.required===false?'':'required ')+'>'+esc(options.value)+'</textarea></label>';
export const formSelect = (label,name,options,selected='',required=true) => '<label class="field"><span>'+esc(label)+'</span><select name="'+name+'"'+(required?' required':'')+'>'+options.map(([value,title])=>'<option value="'+esc(value)+'"'+(value===selected?' selected':'')+'>'+esc(title)+'</option>').join('')+'</select></label>';
export const check = (label,name,checked=false) => '<label class="check"><input type="checkbox" name="'+name+'" '+(checked?'checked':'')+'> <span>'+esc(label)+'</span></label>';
export const attrs = (values={}) => Object.entries(values).map(([name,value])=>'data-'+name+'="'+esc(value)+'"').join(' ');
