(() => {
  const cfg=window.HF_FIREBASE_CONFIG||{},owner=(window.HF_ADMIN_EMAIL||'').trim().toLowerCase();
  let alertAudioContext=null, localAlertsEnabled=false;
  const $=id=>document.getElementById(id);
  let auth,db,started=false,editing={services:null,packages:null,offers:null};
  const cols=['services','packages','offers','orders','subscriptions'];
  const esc=s=>String(s??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const cache={services:[],packages:[],offers:[],orders:[],subscriptions:[],customers:[],renewalRequests:[]};
  const stamp=()=>firebase.firestore.FieldValue.serverTimestamp();
  const msg=(id,text)=>{if($(id))$(id).textContent=text;};
  function notificationStatus(text){msg('notificationStatus',text);}

  async function enableLocalAdminAlerts(user){
    try{
      if(!user || (user.email||'').trim().toLowerCase()!==owner || !user.emailVerified){
        notificationStatus('يجب تسجيل الدخول بحساب المالك الموثّق لتفعيل التنبيهات.');return;
      }
      if(!('Notification' in window)){
        notificationStatus('هذا المتصفح لا يدعم إشعارات النظام. ستظهر التنبيهات داخل لوحة الإدارة فقط.');
      }else if(Notification.permission==='default'){
        const permission=await Notification.requestPermission();
        if(permission!=='granted'){
          notificationStatus('لم تسمح بإشعارات النظام. ستبقى التنبيهات داخل لوحة الإدارة عند فتحها.');
        }
      }
      if(window.AudioContext || window.webkitAudioContext){
        const AudioCtx=window.AudioContext||window.webkitAudioContext;
        alertAudioContext=alertAudioContext||new AudioCtx();
        if(alertAudioContext.state==='suspended')await alertAudioContext.resume();
      }
      localAlertsEnabled=true;
      const btn=$('enableNotifications');if(btn)btn.textContent='التنبيهات مفعّلة';
      notificationStatus(Notification.permission==='granted'
        ? 'تم تفعيل التنبيهات. اترك لوحة الإدارة مفتوحة لاستقبال الطلبات الجديدة.'
        : 'تم تفعيل التنبيهات داخل لوحة الإدارة. اسمح بإشعارات المتصفح إذا أردت ظهورها خارج الصفحة.');
    }catch(e){
      console.error('Local admin alerts:',e);
      notificationStatus('تعذر تفعيل التنبيهات: '+(e.message||'خطأ غير معروف'));
    }
  }

  function playAdminAlertSound(){
    if(!alertAudioContext || alertAudioContext.state!=='running')return;
    try{
      const now=alertAudioContext.currentTime;
      [0,0.22].forEach(offset=>{
        const oscillator=alertAudioContext.createOscillator();
        const gain=alertAudioContext.createGain();
        oscillator.type='sine';oscillator.frequency.value=880;
        gain.gain.setValueAtTime(0.0001,now+offset);
        gain.gain.exponentialRampToValueAtTime(0.16,now+offset+0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001,now+offset+0.16);
        oscillator.connect(gain);gain.connect(alertAudioContext.destination);
        oscillator.start(now+offset);oscillator.stop(now+offset+0.18);
      });
    }catch(e){console.warn('Alert sound unavailable:',e);}
  }

  function showAdminAlert(title,body,tag){
    if(!localAlertsEnabled)return;
    playAdminAlertSound();
    const status=$('notificationStatus');
    if(status)status.textContent=title+' — '+body;
    if('Notification' in window && Notification.permission==='granted'){
      try{
        const notice=new Notification(title,{body,icon:'./homefix-home.jpg',tag,renotify:true});
        notice.onclick=()=>{window.focus();notice.close();};
      }catch(e){console.warn('System notification unavailable:',e);}
    }
  }


  const loginButton=$('login');
  if(loginButton) loginButton.addEventListener('click',async()=>{
    const email=$('email')?.value.trim()||'',password=$('password')?.value||'';
    msg('loginError','');
    if(!email||!password){msg('loginError','اكتب البريد الإلكتروني وكلمة المرور أولاً.');return;}
    if(!auth){msg('loginError','خدمة تسجيل الدخول لم تبدأ. حدّث الصفحة، وإذا استمرت المشكلة افحص تحميل Firebase وإعداداته.');return;}
    loginButton.disabled=true;loginButton.textContent='جارٍ تسجيل الدخول…';
    try{
      const credential=await auth.signInWithEmailAndPassword(email,password);
      const user=credential.user;
      await user.reload();
      await user.getIdToken(true);
      if((user.email||'').trim().toLowerCase()!==owner){await auth.signOut();msg('loginError','هذا الحساب ليس حساب المالك المصرح.');return;}
      if(!user.emailVerified){
        try{await user.sendEmailVerification();msg('loginError','أرسلنا رسالة توثيق جديدة إلى '+user.email+'. افحص الوارد والرسائل غير المرغوب فيها (Spam)، ثم اضغط رابط التوثيق وحاول الدخول مجدداً.');}
        catch(sendError){msg('loginError','تعذر إرسال رسالة التوثيق: '+(sendError.message||sendError.code||'خطأ غير معروف')+'. تأكد من إعدادات قوالب البريد والنطاقات المصرح بها في Firebase.');}
        await auth.signOut();return;
      }
    }
    catch(e){const errors={'auth/invalid-email':'صيغة البريد الإلكتروني غير صحيحة.','auth/user-not-found':'لا يوجد حساب بهذا البريد.','auth/wrong-password':'كلمة المرور غير صحيحة.','auth/invalid-credential':'البريد أو كلمة المرور غير صحيحة.','auth/too-many-requests':'محاولات كثيرة؛ انتظر قليلاً ثم حاول مجدداً.','auth/network-request-failed':'تعذر الاتصال بالإنترنت أو بخدمة Firebase.','auth/operation-not-allowed':'تسجيل الدخول بالبريد وكلمة المرور غير مفعّل.'};msg('loginError',(errors[e.code]||('تعذر تسجيل الدخول: '+(e.message||e.code||'خطأ غير معروف'))));}
    finally{loginButton.disabled=false;loginButton.textContent='دخول آمن';}
  });
  $('logout').onclick=()=>auth?.signOut().catch(e=>msg('loginError','تعذر تسجيل الخروج: '+e.message));
  try{
    if(!window.firebase||!firebase.auth||!firebase.firestore)throw new Error('لم يتم تحميل مكتبات Firebase كاملة. تحقق من الاتصال بالإنترنت ثم حدّث الصفحة.');
    if(!cfg.apiKey||!cfg.projectId||!owner)throw new Error('إعداد Firebase أو بريد المالك غير مكتمل في firebase-config.js.');
    if(!firebase.apps.length)firebase.initializeApp(cfg);
    auth=firebase.auth();db=firebase.firestore();
    $('enableNotifications')?.addEventListener('click',()=>enableLocalAdminAlerts(auth.currentUser));
  }catch(e){msg('loginError','تعذر تشغيل لوحة الإدارة: '+e.message);if(loginButton)loginButton.disabled=true;return;}
  auth.onAuthStateChanged(async u=>{
    if(!u){started=false;$('app').classList.add('hide');$('loginView').classList.remove('hide');$('logout').classList.add('hide');$('who').textContent='';return;}
    try{
      await u.reload();
      await u.getIdToken(true);
      if((u.email||'').trim().toLowerCase()!==owner){await auth.signOut();msg('loginError','هذا الحساب ليس حساب المالك المصرح.');return;}
      if(!u.emailVerified){$('app').classList.add('hide');$('loginView').classList.remove('hide');msg('loginError','بريد المالك غير موثّق بعد. وثّقه ثم سجّل الدخول من جديد.');return;}
      $('loginView').classList.add('hide');$('app').classList.remove('hide');$('logout').classList.remove('hide');$('who').textContent=u.email;
      if(!started){started=true;start();}
      if('Notification' in window && Notification.permission==='granted')notificationStatus('إشعارات المتصفح مسموحة. اضغط تفعيل التنبيهات لتشغيل الصوت داخل اللوحة.');
    }catch(e){$('app').classList.add('hide');$('loginView').classList.remove('hide');msg('loginError','تعذر تحديث صلاحية الدخول: '+(e.message||e.code));}
  });
  document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{
    document.querySelectorAll('[data-tab]').forEach(x=>x.classList.toggle('active',x===b));
    document.querySelectorAll('.tab').forEach(x=>x.classList.add('hide'));
    const target=$(b.dataset.tab+'Tab');if(target)target.classList.remove('hide');else msg('appNotice','تعذر فتح القسم: '+b.textContent+' — تحقق من تحديث ملفات لوحة الإدارة.');
  });
  function sortRows(rows){return rows.sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));}
  function watch(col,fn){
    let firstSnapshot=true;
    return db.collection(col).onSnapshot(s=>{
      if(!firstSnapshot && localAlertsEnabled){
        const added=s.docChanges().filter(change=>change.type==='added');
        added.forEach(change=>{
          const item=change.doc.data()||{};
          if(col==='orders')showAdminAlert('طلب خدمة جديد',`وصل طلب جديد${item.service?' — '+item.service:''}${item.name?' من '+item.name:''}.`,'new-order');
          else if(col==='customers')showAdminAlert('زبون جديد','تم تسجيل زبون جديد في Home Fix.','new-customer');
          else if(col==='renewalRequests' && item.status==='pending')showAdminAlert('طلب تجديد جديد','وصل طلب تجديد اشتراك يحتاج إلى مراجعة الإدارة.','new-renewal');
          else if(col==='subscriptions' && item.source!=='renewal')showAdminAlert('اشتراك جديد','تم إنشاء اشتراك جديد في Home Fix.','new-subscription');
        });
      }
      firstSnapshot=false;
      fn(sortRows(s.docs.map(d=>({id:d.id,...d.data()}))));
    },e=>{
      console.error(col,e);const target=({services:'servicesList',packages:'packagesList',offers:'offersList',orders:'ordersList',subscriptions:'subsList',customers:'customersList',renewalRequests:'renewalsList'})[col];
      if(target)$(target).innerHTML=`<p class="notice">تعذر تحميل البيانات: ${esc(e.message)}</p>`;
    });
  }
  function table(items,fields,actions=true){
    if(!items.length)return '<p class="muted">لا توجد بيانات.</p>';
    return `<div class="selection-tools row"><span class="muted">حدد السجلات التي تريد حذفها من هذا القسم فقط.</span><button type="button" class="danger" data-delete-selected disabled>حذف المحدد (0)</button></div><div style="overflow-x:auto"><table><thead><tr><th><input type="checkbox" data-select-all aria-label="تحديد الكل في هذا القسم"></th>${fields.map(f=>`<th>${f[1]}</th>`).join('')}<th>إجراء</th></tr></thead><tbody>${items.map(x=>`<tr><td><input type="checkbox" data-select-row value="${esc(x.id)}" aria-label="تحديد السجل"></td>${fields.map(f=>`<td>${esc(x[f[0]])}</td>`).join('')}${actions?`<td><div class="row"><button class="secondary" data-edit="${esc(x.id)}">تعديل</button><button class="secondary" data-toggle="${esc(x.id)}">${x.active===false?'تفعيل':'تعطيل'}</button><button class="danger" data-delete="${esc(x.id)}">حذف</button></div></td>`:''}</tr>`).join('')}</tbody></table></div>`;
  }
  function bindBulkDelete(el,col,label){
    if(!el)return;
    const all=el.querySelector('[data-select-all]'),btn=el.querySelector('[data-delete-selected]');
    const boxes=()=>Array.from(el.querySelectorAll('[data-select-row]'));
    const selected=()=>boxes().filter(x=>x.checked).map(x=>x.value);
    const refresh=()=>{
      const count=selected().length,total=boxes().length;
      if(btn){btn.disabled=count===0;btn.textContent=`حذف المحدد (${count})`;}
      if(all){all.checked=total>0&&count===total;all.indeterminate=count>0&&count<total;}
    };
    all?.addEventListener('change',()=>{boxes().forEach(x=>x.checked=all.checked);refresh();});
    boxes().forEach(x=>x.addEventListener('change',refresh));
    btn?.addEventListener('click',async()=>{
      const ids=selected();if(!ids.length)return;
      if(!confirm(`سيتم حذف ${ids.length} سجل من قسم «${label}» فقط. لن تتأثر بيانات الأقسام الأخرى. هل تريد المتابعة؟`))return;
      btn.disabled=true;
      try{
        for(let i=0;i<ids.length;i+=450){
          const batch=db.batch();
          ids.slice(i,i+450).forEach(id=>batch.delete(db.collection(col).doc(id)));
          await batch.commit();
        }
        alert(`تم حذف ${ids.length} سجل من قسم «${label}» فقط.`);
      }catch(e){alert('تعذر حذف السجلات المحددة: '+e.message);btn.disabled=false;}
    });
    refresh();
  }
  function bindActions(el,col,formMap){
    el.querySelectorAll('[data-delete]').forEach(b=>b.onclick=async()=>{if(confirm('متأكد من حذف هذا السجل؟'))try{await db.collection(col).doc(b.dataset.delete).delete();}catch(e){alert('تعذر الحذف: '+e.message);}});
    el.querySelectorAll('[data-toggle]').forEach(b=>b.onclick=async()=>{const x=cache[col].find(y=>y.id===b.dataset.toggle);if(!x)return;try{await db.collection(col).doc(x.id).update({active:x.active===false,updatedAt:stamp()});}catch(e){alert('تعذر تحديث الحالة: '+e.message);}});
    el.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>{const x=cache[col].find(y=>y.id===b.dataset.edit);if(!x)return;editing[col]=x.id;Object.entries(formMap).forEach(([field,id])=>{if($(id))$(id).value=x[field]??'';});});
  }
  function start(){
    watch('services',a=>{cache.services=a;$('servicesList').innerHTML=table(a,[['name','الخدمة'],['price','السعر'],['imageUrl','رابط الصورة'],['active','مفعلة']]);bindActions($('servicesList'),'services',{name:'sName',icon:'sIcon',imageUrl:'sImage',price:'sPrice',description:'sDesc'});bindBulkDelete($('servicesList'),'services','الخدمات');});
    watch('packages',a=>{cache.packages=a;$('packagesList').innerHTML=table(a,[['name','الباقة'],['price','السعر'],['days','المدة'],['active','مفعلة']]);bindActions($('packagesList'),'packages',{name:'pName',price:'pPrice',days:'pDays',description:'pDesc'});bindBulkDelete($('packagesList'),'packages','الباقات');});
    watch('offers',a=>{cache.offers=a;$('offersList').innerHTML=table(a,[['name','العرض'],['price','السعر/الخصم'],['active','مفعل']]);bindActions($('offersList'),'offers',{name:'oName',price:'oPrice',description:'oDesc'});bindBulkDelete($('offersList'),'offers','العروض');});
    watch('orders',a=>{cache.orders=a;$('ordersList').innerHTML=table(a,[['name','الاسم'],['phone','الهاتف'],['service','الخدمة'],['payment','الدفع'],['status','الحالة'],['paymentStatus','حالة الدفع']],false);$('ordersList').querySelectorAll('tbody tr').forEach((tr,i)=>{const x=a[i],td=tr.insertCell(-1);td.innerHTML=`<button data-done="${esc(x.id)}">تأكيد الإنجاز</button> <button class="secondary" data-paid="${esc(x.id)}">تأكيد الدفع</button> <button class="danger" data-delete="${esc(x.id)}">حذف الطلب</button>`;});$('ordersList').querySelectorAll('[data-done]').forEach(b=>b.onclick=()=>db.collection('orders').doc(b.dataset.done).update({status:'completed',updatedAt:stamp()}).catch(e=>alert(e.message)));$('ordersList').querySelectorAll('[data-paid]').forEach(b=>b.onclick=()=>db.collection('orders').doc(b.dataset.paid).update({paymentStatus:'confirmed',updatedAt:stamp()}).catch(e=>alert(e.message)));$('ordersList').querySelectorAll('[data-delete]').forEach(b=>b.onclick=async()=>{if(confirm('حذف هذا الطلب فقط من قسم الطلبات؟'))try{await db.collection('orders').doc(b.dataset.delete).delete();}catch(e){alert('تعذر حذف الطلب: '+e.message);}});bindBulkDelete($('ordersList'),'orders','الطلبات');});
    watch('subscriptions',a=>{cache.subscriptions=a;$('subsList').innerHTML=table(a,[['uid','UID'],['packageName','الباقة'],['price','السعر'],['startDate','البداية'],['endDate','الانتهاء'],['status','الحالة']]);bindActions($('subsList'),'subscriptions',{uid:'subUid',packageName:'subPackage',price:'subPrice',days:'subDays',startDate:'subStart',endDate:'subEnd',status:'subStatus'});bindBulkDelete($('subsList'),'subscriptions','الاشتراكات');});
    watch('customers',a=>{cache.customers=a;$('customersList').innerHTML=table(a,[['name','الاسم'],['email','البريد'],['phone','الهاتف'],['uid','UID']],false);$('customersList').querySelectorAll('tbody tr').forEach(tr=>{const id=tr.querySelector('[data-select-row]')?.value;if(!id)return;const td=tr.insertCell(-1);td.innerHTML=`<button class="danger" data-delete-customer="${esc(id)}">حذف ملف الزبون</button>`;});$('customersList').querySelectorAll('[data-delete-customer]').forEach(b=>b.onclick=async()=>{if(!confirm('سيُحذف ملف هذا الزبون من قائمة الزبائن فقط. لن يُحذف حساب تسجيل الدخول أو طلباته أو اشتراكاته. متابعة؟'))return;try{await db.collection('customers').doc(b.dataset.deleteCustomer).delete();}catch(e){alert('تعذر حذف ملف الزبون: '+e.message);}});bindBulkDelete($('customersList'),'customers','الزبائن');});
    watch('renewalRequests',a=>{
      cache.renewalRequests=a;
      if(!a.length){$('renewalsList').innerHTML='<p class="muted">لا توجد طلبات تجديد حالياً.</p>';return;}
      $('renewalsList').innerHTML=`<div class="selection-tools row"><span class="muted">حدد طلبات التجديد المراد حذفها من هذا القسم فقط.</span><button type="button" class="danger" data-delete-selected disabled>حذف المحدد (0)</button></div><div style="overflow-x:auto"><table><thead><tr><th><input type="checkbox" data-select-all aria-label="تحديد كل طلبات التجديد"></th><th>الزبون</th><th>الباقة</th><th>المدة</th><th>السعر</th><th>الدفع</th><th>الحالة</th><th>إجراء</th></tr></thead><tbody>${a.map(x=>`<tr><td><input type="checkbox" data-select-row value="${esc(x.id)}" aria-label="تحديد طلب التجديد"></td><td>${esc(x.customerName||x.email)}<br>${esc(x.phone)}<br><small>${esc(x.uid)}</small></td><td>${esc(x.packageName)}</td><td>${esc(x.packageDays)} يوم</td><td>${esc(x.price)} د.ع</td><td>${esc(x.paymentMethod)}<br>${esc(x.paymentStatus||'غير مؤكد')}</td><td>${esc(({pending:'بانتظار المراجعة',approved:'مفعّل',rejected:'مرفوض'}[x.status]||x.status))}</td><td><div class="row"><button data-approve="${esc(x.id)}" ${x.status==='approved'?'disabled':''}>تأكيد الدفع والتفعيل</button><button class="danger" data-reject="${esc(x.id)}">رفض</button><button class="danger" data-delete-renewal="${esc(x.id)}">حذف</button></div></td></tr>`).join('')}</tbody></table></div>`;
      $('renewalsList').querySelectorAll('[data-approve]').forEach(b=>b.onclick=()=>activateRenewal(b.dataset.approve));
      $('renewalsList').querySelectorAll('[data-reject]').forEach(b=>b.onclick=async()=>{if(!confirm('تأكيد رفض طلب التجديد؟'))return;try{await db.collection('renewalRequests').doc(b.dataset.reject).update({status:'rejected',updatedAt:stamp()});}catch(e){alert('تعذر رفض الطلب: '+e.message);}});
      $('renewalsList').querySelectorAll('[data-delete-renewal]').forEach(b=>b.onclick=async()=>{if(!confirm('حذف طلب التجديد هذا فقط؟ لن يتغير الاشتراك الحالي أو بيانات الزبون.'))return;try{await db.collection('renewalRequests').doc(b.dataset.deleteRenewal).delete();}catch(e){alert('تعذر حذف طلب التجديد: '+e.message);}});
      bindBulkDelete($('renewalsList'),'renewalRequests','طلبات التجديد');
    });
    const refreshStats=()=>Promise.all(cols.map(c=>db.collection(c).get())).then(ss=>{$('stats').innerHTML=ss.map((s,i)=>`<div class="stat"><span>${['الخدمات','الباقات','العروض','الطلبات','الاشتراكات'][i]}</span><b>${s.size}</b></div>`).join('');}).catch(e=>console.error('stats',e));
    refreshStats();
    db.collection('settings').doc('public').get().then(s=>{
      const x=s.data()||{};$('setWhatsapp').value=x.whatsapp||'';$('setPhone').value=x.phone||'';$('setEmail').value=x.email||'';$('payCash').checked=x.paymentMethods?.cash!==false;
      const c=x.siteContent||{},d=x.siteDesign||{};
      $('cLogo').value=c.logoUrl||'';$('cHeroImage').value=c.heroImageUrl||'';$('cEyebrow').value=c.heroEyebrow||'خدمات منزلية متكاملة في البصرة';$('cHeroTitle').value=c.heroTitle||'بيتك علينا… والراحة إلك';$('cHeroSubtitle').value=c.heroSubtitle||'صيانة منزلية وخدمات موثوقة، بطلب واحد.';$('cManager').value=c.managerName||'أحمد الجوهري';$('cFooter').value=c.footerText||'Home Fix البصرة';
      $('cContactTitle').value=c.contactTitle||'تواصل ويانا';$('cNavHome').value=c.navHome||'الرئيسية';$('cNavServices').value=c.navServices||'الخدمات';$('cNavOrders').value=c.navOrders||'طلب خدمة';$('cNavAccount').value=c.navAccount||'اشتراكي';
      $('dBlue').value=d.blue||'#0759a8';$('dDeep').value=d.deep||'#062b59';$('dOrange').value=d.orange||'#ff8a16';
      ['showServices','showPackages','showOffers','showHero','showOrders','showAccount','showContact'].forEach(k=>{if($(k))$(k).checked=d[k]!==false;});
    }).catch(e=>console.error('settings',e));
  }
  async function activateRenewal(id){
    const req=cache.renewalRequests.find(x=>x.id===id);if(!req)return;
    if(req.paymentMethod!=='cash'){alert('طريقة الدفع لهذا الطلب غير معتمدة.');return;}
    if(req.status!=='pending'){alert('هذا الطلب تمت معالجته مسبقاً.');return;}
    if(!confirm('تأكدت من استلام المبلغ؟ سيُفعّل الاشتراك بعد التأكيد.'))return;
    try{
      const packageSnap=await db.collection('packages').doc(req.packageId||'').get();
      if(!packageSnap.exists||packageSnap.data().active!==true){alert('الباقة لم تعد متاحة. راجع الطلب قبل التفعيل.');return;}
      const currentPackage=packageSnap.data();
      if(Number(currentPackage.price)!==Number(req.price)||Number(currentPackage.days)!==Number(req.packageDays)||String(currentPackage.name||'')!==String(req.packageName||'')){alert('بيانات الباقة تغيرت بعد إرسال الطلب. ارفض الطلب واطلب من الزبون إرساله من جديد.');return;}
      const today=new Date();let start=today;
      const existing=await db.collection('subscriptions').where('uid','==',req.uid).limit(1).get();
      let endBase=today;
      if(!existing.empty){const old=existing.docs[0].data().endDate;const oldDate=old?.toDate?old.toDate():new Date(old);if(!Number.isNaN(oldDate.getTime())&&oldDate>today)endBase=oldDate;}
      const end=new Date(endBase);end.setDate(end.getDate()+Number(req.packageDays));
      const fmt=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
      const sub={uid:req.uid,packageName:req.packageName||'',price:Number(req.price||0),startDate:fmt(start),endDate:fmt(end),days:Number(req.packageDays)||30,status:'active',paymentMethod:'cash',paymentStatus:'confirmed',source:'renewal',updatedAt:stamp()};
      const batch=db.batch();
      if(existing.empty){sub.createdAt=stamp();batch.set(db.collection('subscriptions').doc(),sub);}else batch.update(existing.docs[0].ref,sub);
      batch.update(db.collection('renewalRequests').doc(id),{status:'approved',paymentStatus:'confirmed',approvedAt:stamp(),updatedAt:stamp()});
      await batch.commit();alert('تم تأكيد الدفع وتفعيل الاشتراك.');
    }catch(e){alert('تعذر تفعيل الاشتراك: '+e.message);}
  }
  async function save(col,data){
    try{data.active=true;data.updatedAt=stamp();if(editing[col])await db.collection(col).doc(editing[col]).update(data);else{data.createdAt=stamp();await db.collection(col).add(data);}editing[col]=null;alert('تم الحفظ.');}
    catch(e){alert('تعذر الحفظ: '+e.message);}
  }
  $('saveService').onclick=()=>{const name=$('sName').value.trim(),price=Number($('sPrice').value||0);if(!name||!Number.isFinite(price)||price<0)return alert('أدخل اسم الخدمة وسعراً صحيحاً.');save('services',{name,icon:$('sIcon').value.trim(),imageUrl:$('sImage').value.trim(),price,description:$('sDesc').value.trim()});};
  $('savePackage').onclick=()=>{const name=$('pName').value.trim(),price=Number($('pPrice').value),days=Number($('pDays').value);if(!name||!Number.isFinite(price)||price<0||!Number.isInteger(days)||days<1)return alert('أدخل اسم الباقة وسعراً صحيحاً ومدة لا تقل عن يوم.');save('packages',{name,price,days,description:$('pDesc').value.trim()});};
  $('saveOffer').onclick=()=>save('offers',{name:$('oName').value.trim(),price:$('oPrice').value.trim(),description:$('oDesc').value.trim()});
  ['Service','Package','Offer'].forEach((n,i)=>$('cancel'+n).onclick=()=>{const col=cols[i];editing[col]=null;const map={Service:['sName','sIcon','sImage','sPrice','sDesc'],Package:['pName','pPrice','pDays','pDesc'],Offer:['oName','oPrice','oDesc']}[n];map.forEach(id=>$(id).value='');});
  $('saveSub').onclick=async()=>{
    const uid=$('subUid').value.trim();if(!uid)return alert('أدخل UID حساب الزبون.');
    const packageName=$('subPackage').value.trim(),price=Number($('subPrice').value),days=Number($('subDays').value),startDate=$('subStart').value,endDate=$('subEnd').value,status=$('subStatus').value;
    if(!packageName||!Number.isFinite(price)||price<0||!Number.isInteger(days)||days<1||!startDate||!endDate||endDate<startDate)return alert('أكمل بيانات الاشتراك بصورة صحيحة.');
    const data={uid,packageName,price,days,startDate,endDate,status,paymentMethod:'cash',paymentStatus:'confirmed',updatedAt:stamp()};
    try{const q=await db.collection('subscriptions').where('uid','==',uid).limit(1).get();if(q.empty){data.createdAt=stamp();await db.collection('subscriptions').add(data);}else await q.docs[0].ref.update(data);alert('تم تحديث الاشتراك.');}
    catch(e){alert('تعذر تحديث الاشتراك: '+e.message);}
  };
  $('saveSettings').onclick=async()=>{try{await db.collection('settings').doc('public').set({whatsapp:$('setWhatsapp').value.trim(),phone:$('setPhone').value.trim(),email:$('setEmail').value.trim(),paymentMethods:{cash:$('payCash').checked},updatedAt:stamp()},{merge:true});alert('تم حفظ الإعدادات.');}catch(e){alert(e.message);}};
  $('saveContent').onclick=async()=>{try{const siteContent={logoUrl:$('cLogo').value.trim(),heroImageUrl:$('cHeroImage').value.trim(),heroEyebrow:$('cEyebrow').value.trim(),heroTitle:$('cHeroTitle').value.trim(),heroSubtitle:$('cHeroSubtitle').value.trim(),managerName:$('cManager').value.trim(),footerText:$('cFooter').value.trim(),contactTitle:$('cContactTitle').value.trim(),navHome:$('cNavHome').value.trim(),navServices:$('cNavServices').value.trim(),navOrders:$('cNavOrders').value.trim(),navAccount:$('cNavAccount').value.trim()};await db.collection('settings').doc('public').set({siteContent,updatedAt:stamp()},{merge:true});alert('تم حفظ محتوى الموقع.');}catch(e){alert(e.message);}};
  $('saveDesign').onclick=async()=>{try{const siteDesign={blue:$('dBlue').value,deep:$('dDeep').value,orange:$('dOrange').value,showServices:$('showServices').checked,showPackages:$('showPackages').checked,showOffers:$('showOffers').checked,showHero:$('showHero').checked,showOrders:$('showOrders').checked,showAccount:$('showAccount').checked,showContact:$('showContact').checked};await db.collection('settings').doc('public').set({siteDesign,updatedAt:stamp()},{merge:true});alert('تم حفظ التصميم والأقسام.');}catch(e){alert(e.message);}};
})();
