
const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");

initializeApp();
const db = getFirestore();

async function notifyAdmin(title, body, tag) {
  const snapshot = await db.collection("adminPushTokens").get();

  if (snapshot.empty) {
    console.log("No admin notification devices are registered.");
    return;
  }

  const docs = snapshot.docs;

  for (let start = 0; start < docs.length; start += 500) {
    const chunk = docs.slice(start, start + 500);
    const tokens = chunk.map(doc => doc.get("token")).filter(Boolean);

    if (!tokens.length) continue;

    const result = await getMessaging().sendEachForMulticast({
      tokens,
      data: {
        title,
        body,
        tag,
        url: "/admin.html"
      },
      webpush: {
        headers: { Urgency: "high" },
        fcmOptions: { link: "/admin.html" }
      }
    });

    const removals = [];

    result.responses.forEach((response, index) => {
      if (!response.success) {
        const code = response.error?.code || "";

        if (
          code.includes("registration-token-not-registered") ||
          code.includes("invalid-registration-token")
        ) {
          removals.push(chunk[index].ref.delete());
        }

        console.error("Push send failed:", code);
      }
    });

    if (removals.length) await Promise.all(removals);
  }
}

exports.onNewOrder = onDocumentCreated("orders/{orderId}", async event => {
  const order = event.data?.data() || {};
  const service = typeof order.service === "string" && order.service.trim()
    ? ` — ${order.service.trim()}`
    : "";

  await notifyAdmin("طلب جديد", `وصل طلب خدمة جديد${service}.`, "new-order");
});

exports.onNewCustomer = onDocumentCreated("customers/{customerId}", async event => {
  await notifyAdmin("تسجيل زبون جديد", "تم تسجيل حساب زبون جديد في Home Fix.", "new-customer");
});

exports.onNewSubscription = onDocumentCreated("subscriptions/{subscriptionId}", async event => {
  const subscription = event.data?.data() || {};
  if (subscription.source === "renewal") return;

  await notifyAdmin("اشتراك جديد", "تم إنشاء اشتراك جديد في Home Fix.", "new-subscription");
});

exports.onNewRenewalRequest = onDocumentCreated("renewalRequests/{requestId}", async event => {
  await notifyAdmin("طلب تجديد جديد", "وصل طلب تجديد اشتراك يحتاج إلى مراجعة الإدارة.", "new-renewal");
});
