$('requestForm').addEventListener('submit', async e => {
  e.preventDefault();

  const form = e.currentTarget;
  const formData = new FormData(form);
  const selectedServices = formData.getAll('services');

  if (!selectedServices.length) {
    $('formNote').textContent = 'اختار خدمة واحدة على الأقل.';
    return;
  }

  if (!db) {
    $('formNote').textContent = 'يلزم إعداد Firebase لحفظ الطلبات.';
    return;
  }

  const d = Object.fromEntries(formData);
  d.services = selectedServices;
  d.service = selectedServices.join('، ');
  d.createdAt = firebase.firestore.FieldValue.serverTimestamp();
  d.status = 'pending';
  d.uid = user?.uid || null;

  try {
    await db.collection('orders').add(d);
    $('formNote').textContent = 'وصل طلبك للإدارة بنجاح.';
    form.reset();
  } catch (err) {
    $('formNote').textContent = 'تعذر إرسال الطلب: ' + err.message;
  }
});
