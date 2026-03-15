/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type ApprovalStatus = 'Pending' | 'Approved' | 'Rejected';

export interface Employee {
  id: string;
  name: string;
  number: string;
  role: string;
  team: string;
  avatar?: string;
  cisco_username?: string;
  mustChangePassword?: boolean;
  email?: string;
  phone?: string;
  gender?: string;
  section?: string;
  position?: string;
  extension?: string;
  mfaEnabled?: boolean;
  mfaSecret?: string;
  encryptedData?: string; // For AES-256 sensitive fields
}

export interface QAReview {
  id: string;
  employeeId: string;
  reviewerId: string;
  date: string;
  score: number;
  type: 'Random' | 'Frequent' | 'Targeted';
  status: 'Pending' | 'Approved' | 'Rejected';
  notes: string;
  criteria: {
    greeting: number;
    problemSolving: number;
    softSkills: number;
    closure: number;
  };
}

export interface LeaveRequest {
  id: string;
  employeeId: string;
  type: string;
  startDate: string;
  endDate: string;
  reason: string;
  approvals: {
    coordinator: ApprovalStatus;
    supervisor: ApprovalStatus;
    planning: ApprovalStatus;
  };
}

export interface AuditEntry {
  id: string;
  userId: string;
  user: string;
  action: 'INSERT' | 'UPDATE' | 'DELETE';
  table: string;
  recordId: string;
  oldValue: any;
  newValue: any;
  ip: string;
  timestamp: any;
}

export interface BreakSchedule {
  id: string;
  agentId: string;
  agentName: string;
  date: string; // YYYY-MM-DD
  shift: string;
  status: 'Available' | 'OFF' | 'AL';
  slots: {
    [time: string]: string; // "HH:mm" -> value (code or state)
  };
  updatedAt: any;
  updatedBy: string;
}

export interface SystemSettings {
  modules: {
    dashboard: boolean;
    employees: boolean;
    performance: boolean;
    qa: boolean;
    leaves: boolean;
    gamification: boolean;
    audit: boolean;
  };
  permissions: {
    [role: string]: string[]; // List of allowed tabs/actions
  };
}
