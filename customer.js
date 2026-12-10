
(() => {
  const cfg = window.HF_FIREBASE_CONFIG || {};
  let auth = null, db = null, user = null;
  let activePackages = [], paymentMethods = {cash:true}, unsubSubscription = null, unsubRenewals = null;
  const ready = !!(window.firebase && cfg.apiKey && cfg.apiKey !== "YOUR_API_KEY" && cfg.projectId && cfg.projectId !== "YOUR_PROJECT_ID");
  const $ = id => document.getElementById(id);
  const safe = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const demoServices = [['❄️','التبريد والتكييف','تركيب وصيانة وتنظيف المكيفات ومعالجة أعطال التبريد'],['🚰','السباكة','صيانة الحنفيات والأنابيب ومعالجة التسريبات وأعمال السباكة المنزلية'],['⚡','الكهرباء','فحص وإصلاح الأعطال الكهربائية وأعمال التمديدات والصيانة المنزلية']];
  const showNote = (id, msg) => { const el=$(id); if(el) el.textContent=msg; };

  async function saveCustomerProfile(u, extra = {}) {
    if (!db || !u) throw new Error('اتصال قاعدة البيانات غير جاهز.');

    const ref = db.collection('customers').doc(u.uid);
    const snap = await ref.get();
    const old = snap.exists ? (snap.data() || {}) : {};

    const enteredName = String(extra.name || '').trim();
    const enteredPhone = String(extra.phone || '').trim();
    const savedName = String(u.displayName || old.name || '').trim();
    const savedPhone = String(old.phone || '').trim();

    const profile = {
      uid: u.uid,
      email: u.email || old.email || '',
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    };

    if (enteredName || savedName) profile.name = enteredName || savedName;
    if (enteredPhone || savedPhone) profile.phone = enteredPhone || savedPhone;
    if (!snap.exists) profile.createdAt = firebase.firestore.FieldValue.serverTimestamp();

    await ref.set(profile, { merge: true });
    return { ...old, ...profile };
  }

  if (ready) {
    firebase.initializeApp(cfg);
    auth = firebase.auth();
    db = firebase.firestore();

    auth.onAuthStateChanged(async u => {
      user = u || null;
      renderAccount();

      if (u) {
        try {
          await saveCustomerProfile(u, {
            name: $('userName')?.value || '',
            phone: $('userPhone')?.value || ''
          });
        } catch (e) {
          console.error('Customer profile sync error:', e);
          if ($('accountText')) {
            $('accountText').innerHTML = '<div class="panel">تم تسجيل الدخول، لكن تعذر حفظ ملف الزبون: ' + safe(e.message || e.code) + '</div>';
          }
        }
      }
    });
  }

  function renderServices(items) {
    $('services').innerHTML='';
    $('serviceChoices').innerHTML='';
    items.forEach(s=>{
      const icon=s.icon||'🛠️', name=s.name||s.title||'خدمة', desc=s.description||'';
      const card=document.createElement('article');
      card.className='service-card';
      const visual=s.imageUrl?`<img src="${safe(s.imageUrl)}" alt="${safe(name)}" style="width:72px;height:72px;object-fit:cover;border-radius:16px">`:`<div class="service-icon">${safe(icon)}</div>`;
      card.innerHTML=`${visual}<h3>${safe(name)}</h3><p>${safe(desc)}</p>${s.price?`<b class="price">${safe(s.price)} د.ع</b>`:''}`;
      $('services').append(card);
      const label=document.createElement('label');
      label.className='service-check';
      const input=document.createElement('input');
      input.type='checkbox';
      input.name='services';
      input.value=name;
      const text=document.createElement('span');
      text.textContent=`${icon} ${name}`;
      label.append(input,text);
      $('serviceChoices').append(label);
    });
    if(!items.length) $('serviceChoices').innerHTML='<p class="muted">لا توجد خدمات متاحة حالياً.</p>';
  }

  function renderCards(id,items,kind) {
    const root=$(id);
    root.innerHTML=items.length?'':'<p class="muted">لا توجد بيانات منشورة حالياً.</p>';
    items.forEach(x=>{
      const d=document.createElement('div');
      d.className='panel';
      d.innerHTML=`<span class="pill">${kind}</span><h3>${safe(x.name||x.title)}</h3><p>${safe(x.description||'')}</p>${x.price?`<div class="price">${safe(x.price)} د.ع</div>`:''}`;
      root.append(d);
    });
  }

  function renderPackageOptions() {
    const select=$('renewPackage');
    if(!select)return;
    select.innerHTML='<option value="">اختر الباقة</option>';
    activePackages.forEach(p=>{
      const o=document.createElement('option');
      o.value=p.id;
      o.textContent=`${p.name||'باقة'} — ${p.price??0} د.ع / ${p.days||30} يوم`;
      select.append(o);
    });
  }

  function dateLabel(v) {
    if(!v)return '—';
    let d;
    if(typeof v.toDate==='function') d=v.toDate();
    else if(v instanceof Date) d=v;
    else d=new Date(v);
    return Number.isNaN(d.getTime())?String(v):d.toLocaleDateString('ar-IQ');
  }

  function watchAccount() {
    if(unsubSubscription){
      unsubSubscription();
      unsubSubscription=null;
    }
    if(unsubRenewals){
      unsubRenewals();
      unsubRenewals=null;
    }
    if(!user)return;

    unsubSubscription=db.collection('subscriptions').where('uid','==',user.uid).limit(1).onSnapshot(s=>{
      if(s.empty){
        $('accountText').innerHTML='<div class="panel"><p>ما عندك اشتراك حالياً. اختار باقة وارسِل طلب الاشتراك الأول، والإدارة تفعّله بعد تأكيد الدفع.</p></div>';
        if($('renewalPanel'))$('renewalPanel').querySelector('h3').textContent='الاشتراك الأول';
        if($('renewBtn'))$('renewBtn').textContent='إرسال طلب الاشتراك';
        return;
      }

      if($('renewalPanel'))$('renewalPanel').querySelector('h3').textContent='تجديد الاشتراك';
      if($('renewBtn'))$('renewBtn').textContent='إرسال طلب التجديد';

      const x=s.docs[0].data(), rawEnd=x.endDate?.toDate?x.endDate.toDate():new Date(x.endDate);
      const end=Number.isNaN(rawEnd.getTime())?rawEnd:new Date(rawEnd.getFullYear(),rawEnd.getMonth(),rawEnd.getDate());
      const now=new Date(), today=new Date(now.getFullYear(),now.getMonth(),now.getDate());
      const days=Number.isNaN(end.getTime())?null:Math.max(0,Math.round((end.getTime()-today.getTime())/86400000));
      const status=x.status==='active'&&days===0?'منتهي':({active:'فعّال',pending:'بانتظار التفعيل',expired:'منتهي',suspended:'موقوف'}[x.status]||x.status||'غير محدد');

      $('accountText').innerHTML=`<div class="grid"><div class="panel"><b>الباقة</b><p>${safe(x.packageName||'—')}</p></div><div class="panel"><b>السعر</b><p>${safe(x.price??'—')} د.ع</p></div><div class="panel"><b>بداية الاشتراك</b><p>${safe(dateLabel(x.startDate))}</p></div><div class="panel"><b>نهاية الاشتراك</b><p>${safe(dateLabel(x.endDate))}</p></div><div class="panel"><b>الأيام المتبقية</b><p>${days===null?'—':days+' يوم'}</p></div><div class="panel"><b>الحالة</b><p>${safe(status)}</p></div></div>`;
    },e=>showNote('renewNote','تعذر تحميل الاشتراك: '+e.message));

    unsubRenewals=db.collection('renewalRequests').where('uid','==',user.uid).onSnapshot(s=>{
      const root=$('renewalHistory');
      root.innerHTML='';
      const rows=s.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));

      if(!rows.length){
        root.innerHTML='<p class="muted">لا توجد طلبات سابقة.</p>';
        return;
      }

      rows.forEach(x=>{
        const p=document.createElement('div');
        p.className='panel';
        p.innerHTML=`<b>${safe(x.packageName||'باقة')}</b><p>الحالة: ${safe(({pending:'بانتظار مراجعة الإدارة',approved:'تم التفعيل',rejected:'مرفوض'}[x.status]||x.status||'قيد المراجعة'))}</p><p>طريقة الدفع: ${safe(x.paymentMethod||'—')} — ${safe(x.price??'—')} د.ع</p>`;
        root.append(p);
      });
    },e=>showNote('renewNote','تعذر تحميل طلبات التجديد: '+e.message));
  }

  function renderAccount() {
    if(!user){
      $('authBox').classList.remove('hide');
      $('accountInfo').classList.add('hide');
      if(unsubSubscription)unsubSubscription();
      if(unsubRenewals)unsubRenewals();
      return;
    }

    $('authBox').classList.add('hide');
    $('accountInfo').classList.remove('hide');
    $('accountText').textContent='جاري تحميل بيانات اشتراكك...';
    watchAccount();
  }

  if(ready){
    db.collection('settings').doc('public').onSnapshot(s=>{
      const x=s.data()||{},m=x.paymentMethods||{cash:true},c=x.siteContent||{},d=x.siteDesign||{};
      paymentMethods={cash:m.cash!==false};
      const anyPayment=paymentMethods.cash;
      const orderSubmit=$('requestForm')?.querySelector('button[type=submit]');
      if(orderSubmit)orderSubmit.disabled=!anyPayment;
      if(!anyPayment)showNote('formNote','طرق الدفع غير متاحة حالياً. تواصل مع الإدارة.');
      if($('renewBtn'))$('renewBtn').disabled=!anyPayment;
      const renewPay=$('renewPayment');
      if(renewPay){renewPay.value='cash';renewPay.disabled=!paymentMethods.cash;}
      document.querySelectorAll('input[name=payment]').forEach(el=>{
        el.checked=el.value==='cash';
        el.disabled=!paymentMethods.cash;
        el.required=el.value==='cash';
      });

      const setText=(id,v)=>{
        const el=$(id);
        if(el&&v)el.textContent=v;
      };

      $('siteLogo').src=c.logoUrl||'assets/homefix-logo.jpg';
      $('footerLogo').src=c.logoUrl||'assets/homefix-logo.jpg';
      $('heroImage').src=c.heroImageUrl||'assets/homefix-home.jpg';
      setText('heroEyebrow',c.heroEyebrow);
      setText('heroTitle',c.heroTitle);
      setText('heroSubtitle',c.heroSubtitle);
      setText('managerName',c.managerName);
      setText('footerManager',c.managerName);
      setText('footerText',c.footerText);
      setText('contactTitle',c.contactTitle);
      setText('navAccount',c.navAccount);

      const navs=document.querySelectorAll('.nav-link');
      if(navs[0]&&c.navHome)navs[0].textContent=c.navHome;
      if(navs[1]&&c.navServices)navs[1].textContent=c.navServices;
      if(navs[2]&&c.navOrders)navs[2].textContent=c.navOrders;

      const link=(id,prefix,value)=>{
        const el=$(id);
        if(!el)return;
        if(value){
          el.href=prefix+value;
          el.classList.remove('hide');
        }else{
          el.href='#';
          el.classList.add('hide');
        }
      };

      link('phoneLink','tel:',x.phone);
      link('whatsappLink','https://wa.me/',(x.whatsapp||'').replace(/[^0-9]/g,''));
      link('emailLink','mailto:',x.email);

      if($('phoneText'))$('phoneText').textContent=x.phone||'اتصل بنا';
      if($('emailText'))$('emailText').textContent=x.email||'راسلنا';

      const root=document.documentElement.style;
      if(d.blue)root.setProperty('--blue',d.blue);
      if(d.deep)root.setProperty('--deep',d.deep);
      if(d.orange)root.setProperty('--orange',d.orange);

      const toggle=(id,show)=>{
        const el=$(id);
        if(el)el.classList.toggle('hide',show===false);
      };

      toggle('homePage',true);
      toggle('servicesPage',d.showServices!==false);
      toggle('packagesSection',d.showPackages!==false);
      toggle('offersSection',d.showOffers!==false);
      toggle('ordersPage',d.showOrders!==false);
      toggle('accountPage',d.showAccount!==false);
      toggle('contactSection',d.showContact!==false);

      const hero=$('heroImage');
      if(hero)hero.closest('.hero').classList.toggle('hide',d.showHero===false);
      if($('navAccount'))$('navAccount').classList.toggle('hide',d.showAccount===false);
      if(navs[1])navs[1].classList.toggle('hide',d.showServices===false);
      if(navs[2])navs[2].classList.toggle('hide',d.showOrders===false);
      if(navs[3])navs[3].classList.toggle('hide',d.showAccount===false);

      const activePage=document.querySelector('.page-screen.active');
      if(activePage&&activePage.classList.contains('hide'))showPage('home');
    },e=>console.error('settings listener',e));

    db.collection('services').where('active','==',true).onSnapshot(s=>{
      const a=s.docs.map(d=>d.data());
      renderServices(a.length?a:demoServices.map(x=>({icon:x[0],name:x[1],description:x[2]})));
    },()=>renderServices(demoServices.map(x=>({icon:x[0],name:x[1],description:x[2]}))));

    db.collection('packages').where('active','==',true).onSnapshot(s=>{
      activePackages=s.docs.map(d=>({id:d.id,...d.data()}));
      renderCards('packages',activePackages,'باقة');
      renderPackageOptions();
    },e=>{
      console.error(e);
      renderCards('packages',[],'باقة');
      renderPackageOptions();
    });

    db.collection('offers').where('active','==',true).onSnapshot(s=>renderCards('offers',s.docs.map(d=>d.data()),'عرض'),()=>renderCards('offers',[],'عرض'));
  } else {
    renderServices(demoServices.map(x=>({icon:x[0],name:x[1],description:x[2]})));
    renderCards('packages',[],'باقة');
    renderCards('offers',[],'عرض');
  }

  const pageTargets={home:'homePage',services:'servicesPage',orders:'ordersPage',account:'accountPage'};

  function showPage(page){
    const id=pageTargets[page]||'homePage';
    document.querySelectorAll('.page-screen').forEach(x=>x.classList.remove('active'));
    const target=$(id);

    if(target&&!target.classList.contains('hide')){
      target.classList.add('active');
    }else{
      page='home';
      $('homePage').classList.add('active');
    }

    document.querySelectorAll('.nav-link').forEach(n=>n.classList.toggle('active',n.dataset.page===page));
    history.replaceState(null,'','#'+page);
    window.scrollTo(0,0);
  }

  document.querySelectorAll('.nav-link').forEach(a=>a.addEventListener('click',e=>{
    e.preventDefault();
    showPage(a.dataset.page);
  }));

  const initialPage=location.hash.replace('#','');
  if(pageTargets[initialPage]&&initialPage!=='home')showPage(initialPage);

  $('requestForm').addEventListener('submit',async e=>{
    e.preventDefault();
    const form=e.currentTarget,formData=new FormData(form),selectedServices=formData.getAll('services');

    if(!selectedServices.length){
      showNote('formNote','اختار خدمة واحدة على الأقل، وتگدر تختار أكثر من خدمة.');
      return;
    }

    if(formData.get('payment')!=='cash'){
      showNote('formNote','طريقة الدفع المتاحة حالياً هي الدفع النقدي فقط.');
      return;
    }

    if(!db){
      showNote('formNote','يلزم إعداد Firebase لحفظ الطلبات.');
      return;
    }

    const d=Object.fromEntries(formData);
    d.services=selectedServices;
    d.service=selectedServices.join('، ');
    d.createdAt=firebase.firestore.FieldValue.serverTimestamp();
    d.status='pending';
    d.uid=user?.uid||null;

    try{
      await db.collection('orders').add(d);
      showNote('formNote','وصل طلبك للإدارة بنجاح.');
      form.reset();
    }catch(err){
      showNote('formNote','تعذر إرسال الطلب: '+err.message);
    }
  });

  $('loginBtn').onclick=async()=>{
    if(!auth)return showNote('authNote','أكمل إعداد Firebase أولاً.');

    const email=$('userEmail').value.trim();
    const password=$('userPassword').value;
    if(!email || !password)return showNote('authNote','أدخل البريد الإلكتروني وكلمة المرور.');

    const btn=$('loginBtn');
    btn.disabled=true;
    showNote('authNote','جارٍ تسجيل الدخول وحفظ بيانات الزبون...');
    try{
      const cred=await auth.signInWithEmailAndPassword(email,password);
      await saveCustomerProfile(cred.user, {
        name:$('userName').value.trim(),
        phone:$('userPhone').value.trim()
      });
      showPage('account');
      $('accountInfo').classList.remove('hide');
      $('authBox').classList.add('hide');
      $('accountText').innerHTML='<div class="panel">تم تسجيل الدخول وحفظ بيانات حسابك بنجاح.</div>';
      watchAccount();
    }catch(e){
      const messages={
        'auth/invalid-email':'صيغة البريد الإلكتروني غير صحيحة.',
        'auth/user-not-found':'لا يوجد حساب بهذا البريد. أنشئ حساباً أولاً.',
        'auth/wrong-password':'كلمة المرور غير صحيحة.',
        'auth/invalid-credential':'البريد أو كلمة المرور غير صحيحة.',
        'auth/too-many-requests':'محاولات كثيرة. انتظر قليلاً ثم حاول مرة أخرى.',
        'auth/network-request-failed':'الاتصال بالإنترنت غير مستقر. حاول مرة ثانية.',
        'permission-denied':'تم تسجيل الدخول، لكن صلاحيات Firestore تمنع حفظ ملف الزبون.'
      };
      showNote('authNote','تعذر تسجيل الدخول: '+(messages[e.code]||e.message||e.code));
    }finally{
      btn.disabled=false;
    }
  };

  $('signupBtn').onclick=async()=>{
    if(!auth||!db)return showNote('authNote','الخدمة غير جاهزة حالياً. حدّث الصفحة وحاول مجدداً.');

    const email=$('userEmail').value.trim();
    const password=$('userPassword').value;
    const name=$('userName').value.trim();
    const phone=$('userPhone').value.trim();

    if(!name||!phone||!email||password.length<6){
      return showNote('authNote','أدخل الاسم والهاتف والبريد وكلمة مرور من 6 أحرف على الأقل.');
    }

    const btn=$('signupBtn');
    btn.disabled=true;
    showNote('authNote','جارٍ إنشاء الحساب...');

    try{
      const cred=await auth.createUserWithEmailAndPassword(email,password);

      await cred.user.updateProfile({displayName:name});
      await cred.user.getIdToken(true);

      await saveCustomerProfile(cred.user, { name, phone });

      showPage('account');
      $('accountInfo').classList.remove('hide');
      $('authBox').classList.add('hide');
      $('accountText').innerHTML='<div class="panel">تم إنشاء حسابك بنجاح. تگدر هسه تختار باقة وترسل طلب الاشتراك الأول.</div>';
      watchAccount();

    }catch(e){
      const messages={
        'auth/email-already-in-use':'هذا البريد مسجّل من قبل. استخدم تسجيل الدخول بدلاً من إنشاء حساب جديد.',
        'auth/invalid-email':'صيغة البريد الإلكتروني غير صحيحة.',
        'auth/weak-password':'كلمة المرور لازم تكون 6 أحرف على الأقل.',
        'auth/network-request-failed':'الاتصال بالإنترنت غير مستقر. حاول مرة ثانية.',
        'permission-denied':'تم إنشاء حساب الدخول، لكن تعذر حفظ ملف الزبون بسبب صلاحيات قاعدة البيانات.'
      };

      const detail=messages[e.code]||e.message||e.code;

      if(auth.currentUser){
        $('authBox').classList.add('hide');
        $('accountInfo').classList.remove('hide');
        $('accountText').innerHTML='<div class="panel">تم إنشاء حساب الدخول، لكن تعذر حفظ ملف الزبون: '+safe(detail)+'. أعد المحاولة أو تواصل مع الإدارة.</div>';
        showPage('account');
      }else{
        showNote('authNote','تعذر إنشاء الحساب: '+detail);
      }

    }finally{
      btn.disabled=false;
    }
  };

  $('logoutBtn').onclick=()=>auth?.signOut();

  $('renewBtn').onclick=async()=>{
    if(!user)return showNote('renewNote','سجّل الدخول أولاً.');
    if(!db)return showNote('renewNote','اتصال Firebase غير جاهز.');

    const packageId=$('renewPackage').value;
    const p=activePackages.find(x=>x.id===packageId);
    const paymentMethod='cash';

    if(!packageId||!p)return showNote('renewNote','اختار باقة صحيحة.');

    if(!Number.isFinite(Number(p.price))||Number(p.price)<0||!Number.isFinite(Number(p.days))||Number(p.days)<1){
      return showNote('renewNote','بيانات الباقة غير صحيحة. راجع الإدارة.');
    }

    if(!paymentMethods.cash)return showNote('renewNote','الدفع النقدي غير متاح حالياً.');

    try{
      const profileSnap=await db.collection('customers').doc(user.uid).get();
      const profile=profileSnap.data()||{};

      await db.collection('renewalRequests').add({
        uid:user.uid,
        email:user.email||'',
        customerName:profile.name||user.displayName||'',
        phone:profile.phone||'',
        packageId,
        packageName:p.name||'',
        packagePrice:Number(p.price),
        packageDays:Number(p.days),
        price:Number(p.price),
        paymentMethod,
        status:'pending',
        paymentStatus:'unconfirmed',
        requestType:(await db.collection('subscriptions').where('uid','==',user.uid).limit(1).get()).empty?'new':'renewal',
        createdAt:firebase.firestore.FieldValue.serverTimestamp()
      });

      showNote('renewNote','تم إرسال طلبك بنجاح. يبقى بانتظار مراجعة الإدارة وتأكيد الدفع.');

    }catch(e){
      showNote('renewNote','تعذر إرسال الطلب: '+e.message);
    }
  };

  if('serviceWorker'in navigator){
    window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
  }

})();
