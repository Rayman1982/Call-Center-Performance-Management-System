/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged, User, signInAnonymously } from 'firebase/auth';
import { getFirestore, collection, doc, setDoc, addDoc, updateDoc, deleteDoc, onSnapshot, query, orderBy, limit, getDoc, getDocs, Timestamp, where } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import CryptoJS from 'crypto-js';
import bcrypt from 'bcryptjs';

// Initialize Firebase
const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const googleProvider = new (GoogleAuthProvider as any)();

// Encryption Key (In a real app, this should be managed securely)
const SECRET_KEY = process.env.VITE_ENCRYPTION_KEY || 'golden-touch-secret-key-2026';

// Encryption Helpers (AES-256)
export const encryptData = (data: string): string => {
  return CryptoJS.AES.encrypt(data, SECRET_KEY).toString();
};

export const decryptData = (ciphertext: string): string => {
  const bytes = CryptoJS.AES.decrypt(ciphertext, SECRET_KEY);
  return bytes.toString(CryptoJS.enc.Utf8);
};

// Auth Helpers
export const loginWithGoogle = async () => {
  try {
    return await signInWithPopup(auth, googleProvider);
  } catch (error: any) {
    if (error.code === 'auth/popup-closed-by-user' || error.code === 'auth/cancelled-by-user') {
      console.warn('Login process was cancelled by the user.');
      return null;
    }
    console.error('Login failed:', error);
    throw error;
  }
};

export const loginWithCisco = async (username: string, password: string): Promise<any> => {
  try {
    const normalizedUsername = username.trim().toLowerCase();
    
    const q = query(collection(db, 'employees'), where('cisco_username', '==', normalizedUsername));
    const querySnapshot = await getDocs(q);
    
    if (querySnapshot.empty) {
      throw new Error(`User not found: ${normalizedUsername}`);
    }
    
    const docSnap = querySnapshot.docs[0];
    const userData = docSnap.data();
    const isMatch = bcrypt.compareSync(password, userData.password_hash);
    
    if (!isMatch) {
      throw new Error('Invalid password');
    }
    
    try {
      const authResult = await signInAnonymously(auth);
      return { 
        id: docSnap.id, 
        ...userData, 
        firebaseUid: authResult.user.uid 
      };
    } catch (authError: any) {
      if (authError.code === 'auth/admin-restricted-operation' || authError.code === 'auth/operation-not-allowed') {
        const msg = 'يجب تفعيل "Anonymous Authentication" في لوحة تحكم Firebase لتتمكن من تسجيل الدخول بحساب Cisco.';
        throw new Error(msg);
      }
      throw authError;
    }
  } catch (error) {
    console.error('Cisco Login Error:', error);
    throw error;
  }
};

export const logout = () => signOut(auth);

// Firestore Error Handler
export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData.map(provider => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    },
    operationType,
    path
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Audit Logger Helper (Enhanced)
export async function logAudit(action: 'INSERT' | 'UPDATE' | 'DELETE', table: string, recordId: string, oldValue: any, newValue: any) {
  if (!auth.currentUser) return;
  
  let ip = 'Unknown';
  try {
    const response = await fetch('https://api.ipify.org?format=json');
    const data = await response.json();
    ip = data.ip;
  } catch (e) {
    console.warn('Could not fetch IP for audit log');
  }
  
  try {
    await addDoc(collection(db, 'audit_log'), {
      userId: auth.currentUser.uid,
      user: auth.currentUser.displayName || auth.currentUser.email || 'Unknown',
      action,
      table,
      recordId,
      oldValue: oldValue ? encryptData(JSON.stringify(oldValue)) : null, // Encrypt sensitive data in logs
      newValue: newValue ? encryptData(JSON.stringify(newValue)) : null,
      ip,
      timestamp: Timestamp.now()
    });
  } catch (error) {
    console.error('Failed to log audit:', error);
  }
}
