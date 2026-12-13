importScripts("https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js");

firebase.initializeApp({
  apiKey: "AIzaSyDCjcXOvsq_-LYVNi5KoTMwmI4cYjndfVY",
  authDomain: "camgo-spark-prod.firebaseapp.com",
  projectId: "camgo-spark-prod",
  storageBucket: "camgo-spark-prod.firebasestorage.app",
  messagingSenderId: "697563589543",
  appId: "1:697563589543:web:f334551da156fe4f706482"
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  const title = payload?.notification?.title || "CamGo Update";
  const options = {
    body: payload?.notification?.body || "",
    icon: "/pwa-192x192.png",
    data: payload?.data || {}
  };
  self.registration.showNotification(title, options);
});
