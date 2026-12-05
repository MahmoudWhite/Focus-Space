/*
  Rooms need a free Firebase project. See ROOMS-SETUP.md.
  Paste the config Firebase gives you between the braces below, then upload this file.
  (These values are safe to publish: your data is protected by the security rules in firestore.rules.)
*/
window.FIREBASE_CONFIG = {
  // apiKey: "…",
  // authDomain: "your-project.firebaseapp.com",
  // projectId: "your-project",
  // storageBucket: "your-project.appspot.com",
  // messagingSenderId: "…",
  // appId: "…",
};
// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyBKr9K5WOfyMQ3PHbC9H3qUNdIAC6N4l7k",
  authDomain: "focuspace-chat-room.firebaseapp.com",
  projectId: "focuspace-chat-room",
  storageBucket: "focuspace-chat-room.firebasestorage.app",
  messagingSenderId: "421985497033",
  appId: "1:421985497033:web:b9cf046740396b84870218",
  measurementId: "G-HRTV2HQL3F"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const analytics = getAnalytics(app);
