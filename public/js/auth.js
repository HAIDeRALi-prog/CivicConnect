import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.0/firebase-app.js";
import {
  getAuth,
  setPersistence,
  browserSessionPersistence,
  onIdTokenChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  GoogleAuthProvider,
  signInWithPopup,
  signOut
} from "https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js";

const KEY = "civicconnect-token";

window.authReady = (async () => {
  const response = await fetch("/api/firebase-config");
  if (!response.ok) {
    throw new Error("Firebase web configuration is unavailable.");
  }
  const firebaseConfig = await response.json();
  const app = initializeApp(firebaseConfig);
  const auth = getAuth(app);

  await new Promise((resolve) => {
    onIdTokenChanged(auth, async (user) => {
      if (user) {
        sessionStorage.setItem(KEY, await user.getIdToken());
      } else {
        sessionStorage.removeItem(KEY);
      }
      window.updateNav?.();
      resolve();
    });
  });

  window.civicAuth = {
    async register(name, email, password) {
      await setPersistence(auth, browserSessionPersistence);
      const { user } = await createUserWithEmailAndPassword(auth, email, password);
      let profileResponse;
      try {
        profileResponse = await fetch("/api/auth/profile", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${await user.getIdToken()}`
          },
          body: JSON.stringify({ name })
        });
      } finally {
        await signOut(auth);
      }
      if (!profileResponse?.ok) {
        throw new Error("Could not save your profile.");
      }
    },
    async login(email, password) {
      await setPersistence(auth, browserSessionPersistence);
      await signInWithEmailAndPassword(auth, email, password);
    },
    async google() {
      await setPersistence(auth, browserSessionPersistence);
      const { user } = await signInWithPopup(auth, new GoogleAuthProvider());
      const response = await fetch("/api/auth/profile", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${await user.getIdToken()}`
        },
        body: JSON.stringify({
          name: (user.displayName || user.email || "Google user").slice(0, 80)
        })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.approval !== "approved") {
        await signOut(auth);
        throw new Error(response.ok
          ? "Your account is waiting for admin approval."
          : "Google login failed.");
      }
    },
    logout: () => signOut(auth)
  };
})();
