import { db, auth, logAudit } from '../firebase';
import { collection, addDoc, query, where, getDocs, setDoc, doc } from 'firebase/firestore';
import bcrypt from 'bcryptjs';
import { Employee } from '../types';

export const importEmployeesFromCSV = async (csvText: string, mapping: any = {}) => {
  const lines = csvText.trim().split('\n');
  if (lines.length < 2) return { success: false, message: 'File is empty or invalid' };

  const delimiter = lines[0].includes(';') ? ';' : ',';
  const headers = lines[0].split(delimiter).map(h => h.trim());
  const employees: any[] = [];

  // Helper to find index by mapped name or default
  const getIdx = (key: string) => {
    const mappedName = mapping[key] || key;
    return headers.findIndex(h => h.toLowerCase() === mappedName.toLowerCase());
  };

  const idx = {
    cisco_username: getIdx('cisco_username'),
    name: getIdx('name'),
    number: getIdx('number'),
    extension: getIdx('extension'),
    gender: getIdx('gender'),
    section: getIdx('section'),
    position: getIdx('position'),
    email: getIdx('email'),
    phone: getIdx('phone'),
    cood: getIdx('cood')
  };

  // Helper to map roles based on position and section
  const getRoleFromPosition = (position: string, section: string) => {
    const pos = position.toLowerCase();
    const sec = section.toLowerCase();
    
    if (sec.includes('quality')) return 'QA Agent';
    if (pos.includes('manager') && !pos.includes('system')) return 'Admin/Director';
    if (pos.includes('supervisor') && pos.includes('system')) return 'System Administrator';
    if (pos.includes('supervisor')) return 'Supervisor';
    if (pos.includes('teamleaders')) return 'Coordinator';
    return 'Agent';
  };

  for (let i = 1; i < lines.length; i++) {
    const values = lines[i].split(delimiter).map(v => v.trim());
    if (values.length < 3) continue; 

    const posVal = idx.position !== -1 ? values[idx.position] : 'Agent';
    const secVal = idx.section !== -1 ? values[idx.section] : 'General';
    
    const employeeData = {
      cood: idx.cood !== -1 ? values[idx.cood] : '',
      name: idx.name !== -1 ? values[idx.name] : 'Unknown',
      number: idx.number !== -1 ? values[idx.number] : (idx.extension !== -1 ? values[idx.extension] : values[0]),
      extension: idx.extension !== -1 ? values[idx.extension] : '',
      cisco_username: idx.cisco_username !== -1 ? values[idx.cisco_username].toLowerCase() : '',
      gender: idx.gender !== -1 ? values[idx.gender] : 'Male',
      section: secVal,
      position: posVal,
      email: idx.email !== -1 ? values[idx.email] : '',
      phone: idx.phone !== -1 ? values[idx.phone] : '',
      mustChangePassword: true,
      role: getRoleFromPosition(posVal, secVal),
      team: secVal,
    };

    if (employeeData.cisco_username) {
      employees.push(employeeData);
    }
  }

  const defaultPassword = 'Newpass@123';
  const salt = bcrypt.genSaltSync(10);
  const passwordHash = bcrypt.hashSync(defaultPassword, salt);

  let importedCount = 0;
  let skippedCount = 0;
  const importedUsernames: string[] = [];

  console.log('Starting bulk import for employees:', employees.length);

  for (const emp of employees) {
    try {
      // Check if employee already exists by cisco_username
      const q = query(collection(db, 'employees'), where('cisco_username', '==', emp.cisco_username));
      const querySnapshot = await getDocs(q);

      const dataToSave = {
        ...emp,
        password_hash: passwordHash,
        updatedAt: new Date().toISOString(),
      };

      if (!querySnapshot.empty) {
        // Update existing
        const existingDoc = querySnapshot.docs[0];
        await setDoc(doc(db, 'employees', existingDoc.id), dataToSave, { merge: true });
      } else {
        // Create new with cisco_username as ID
        await setDoc(doc(db, 'employees', emp.cisco_username), {
          ...dataToSave,
          createdAt: new Date().toISOString(),
        });
      }
      
      importedCount++;
      importedUsernames.push(emp.cisco_username);
    } catch (error) {
      console.error(`Failed to import ${emp.cisco_username}:`, error);
      skippedCount++;
    }
  }

  // Log the audit
  await logAudit('INSERT', 'Employees', 'BULK_IMPORT', null, {
    action: 'Bulk Data Import',
    importedCount,
    skippedCount,
    usernames: importedUsernames
  });

  return { success: true, count: importedCount, skipped: skippedCount };
};
