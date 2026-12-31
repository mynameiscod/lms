import { pushClientError } from '../utils/errorStore';
import { markPendingCall } from '../utils/pendingCall';
import { loginRedirectFor } from '../utils/loginPath';
import type { LeadAccessSetting } from '../types';

export interface LeadCampaignOption { key: string; name: string; platform: string; leads: number; lastAt?: string; status?: string; createdAt?: string }

// Use relative URL (no hardcoded domain) - works with any deployment
const API_BASE_URL = process.env.REACT_APP_API_URL || '/api/v1';

const getAuthHeaders = () => {
  const token = localStorage.getItem('token');
  const tenantId = localStorage.getItem('tenantId');
  
  return {
    'Content-Type': 'application/json',
    ...(token && { 'Authorization': `Bearer ${token}` }),
    ...(tenantId && { 'X-Tenant-Id': tenantId })
  };
};

// Wrapper for authenticated API calls with proper error handling
const authenticatedFetch = async (url: string, options: RequestInit = {}) => {
  const token = localStorage.getItem('token');
  const tenantId = localStorage.getItem('tenantId');
  
  console.log('[API] authenticatedFetch called:', {
    url,
    method: options.method || 'GET',
    hasToken: !!token,
    hasTenantId: !!tenantId,
    tokenPreview: token ? `${token.substring(0, 20)}...` : null
  });
  
  if (!token && !url.includes('/auth/')) {
    const errorMsg = 'Authentication required. Please log in first.';
    console.error('[API]', errorMsg);
    throw new Error(errorMsg);
  }

  const headers = {
    ...getAuthHeaders(),
    ...options.headers
  };

  console.log('[API] Request headers:', {
    'Content-Type': headers['Content-Type'],
    'Authorization': headers['Authorization'] ? `${headers['Authorization'].substring(0, 20)}...` : 'Missing',
    'X-Tenant-Id': headers['X-Tenant-Id']
  });

  const response = await fetch(url, {
    ...options,
    headers
  });

  console.log('[API] Response:', { url, status: response.status });

  // Handle 401 Unauthorized - user session expired or account deactivated
  if (response.status === 401) {
    const errorData = await response.json().catch(() => ({ message: 'Session expired' }));
    console.log('[API] 401 Unauthorized - clearing session and redirecting to login');
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    localStorage.removeItem('tenantId');
    
    // Redirect to login with appropriate message
    const message = errorData.code === 'ACCESS_ENDED' && errorData.message
      ? errorData.message
      : errorData.code === 'ACCOUNT_DEACTIVATED'
      ? 'Your account has been deactivated. Please contact your administrator.'
      : 'Your session has expired. Please log in again.';
    
    // Store message to show on login page
    localStorage.setItem('loginMessage', message);
    
    // Redirect to login - use replace to ensure navigation happens immediately
    // Back to the same page after signing in again (CareerPilot pages carry it as ?next=).
    window.location.replace(loginRedirectFor(window.location.pathname, window.location.search));
    
    // Return a never-resolving promise to prevent further code execution
    return new Promise(() => {});
  }

  if (!response.ok) {
    const error = await response.json().catch(() => ({ message: response.statusText }));
    console.error('[API] Request failed:', { status: response.status, error });
    pushClientError(options.method || 'GET', url, response.status, error.message || `HTTP ${response.status}`);
    throw new Error(error.message || `API Error: ${response.status}`);
  }

  return response.json();
};

// Export for use in other API files
export { authenticatedFetch, API_BASE_URL };

// Auth API
export const authApi = {
  login: async (email: string, password: string) => {
    const response = await fetch(`${API_BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    if (!response.ok) throw new Error('Login failed');
    return response.json();
  },

  register: async (firstName: string, lastName: string, email: string, password: string, tenantId: string) => {
    const response = await fetch(`${API_BASE_URL}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ firstName, lastName, email, password, tenantId })
    });
    if (!response.ok) throw new Error('Registration failed');
    return response.json();
  }
};

// Course API
export const courseApi = {
  getCourses: async (filters?: { isActive?: boolean; isPublished?: boolean }) => {
    const params = new URLSearchParams();
    if (filters?.isActive !== undefined) params.append('isActive', String(filters.isActive));
    if (filters?.isPublished !== undefined) params.append('isPublished', String(filters.isPublished));
    const queryString = params.toString();
    const url = `${API_BASE_URL}/courses${queryString ? `?${queryString}` : ''}`;
    
    const response = await fetch(url, {
      method: 'GET',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to fetch courses');
    return response.json();
  },

  getCourseById: async (courseId: string) => {
    const response = await fetch(`${API_BASE_URL}/courses/${courseId}`, {
      method: 'GET',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to fetch course');
    return response.json();
  },

  createCourse: async (courseData: any) => {
    const response = await fetch(`${API_BASE_URL}/courses`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(courseData)
    });
    if (!response.ok) throw new Error('Failed to create course');
    return response.json();
  },

  updateCourse: async (courseId: string, courseData: any) => {
    const response = await fetch(`${API_BASE_URL}/courses/${courseId}`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(courseData)
    });
    if (!response.ok) throw new Error('Failed to update course');
    return response.json();
  },

  deleteCourse: async (courseId: string) => {
    const response = await fetch(`${API_BASE_URL}/courses/${courseId}`, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to delete course');
    return response.json();
  },

  toggleCourseStatus: async (courseId: string, status: { isActive?: boolean; isPublished?: boolean }) => {
    const response = await fetch(`${API_BASE_URL}/courses/${courseId}/status`, {
      method: 'PATCH',
      headers: getAuthHeaders(),
      body: JSON.stringify(status)
    });
    if (!response.ok) throw new Error('Failed to update course status');
    return response.json();
  }
};

// Subject API
export const subjectApi = {
  getSubjects: async (filters?: { courseId?: string; isActive?: boolean }) => {
    const params = new URLSearchParams();
    if (filters?.courseId) params.append('courseId', filters.courseId);
    if (filters?.isActive !== undefined) params.append('isActive', String(filters.isActive));
    const queryString = params.toString();
    const url = `${API_BASE_URL}/subjects${queryString ? `?${queryString}` : ''}`;
    
    const response = await fetch(url, {
      method: 'GET',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to fetch subjects');
    return response.json();
  },

  getSubjectsByCourse: async (courseId: string) => {
    const response = await fetch(`${API_BASE_URL}/subjects/course/${courseId}`, {
      method: 'GET',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to fetch subjects');
    return response.json();
  },

  getSubjectById: async (subjectId: string) => {
    const response = await fetch(`${API_BASE_URL}/subjects/${subjectId}`, {
      method: 'GET',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to fetch subject');
    return response.json();
  },

  createSubject: async (subjectData: any) => {
    const response = await fetch(`${API_BASE_URL}/subjects`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(subjectData)
    });
    if (!response.ok) throw new Error('Failed to create subject');
    return response.json();
  },

  updateSubject: async (subjectId: string, subjectData: any) => {
    const response = await fetch(`${API_BASE_URL}/subjects/${subjectId}`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(subjectData)
    });
    if (!response.ok) throw new Error('Failed to update subject');
    return response.json();
  },

  deleteSubject: async (subjectId: string) => {
    const response = await fetch(`${API_BASE_URL}/subjects/${subjectId}`, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to delete subject');
    return response.json();
  },

  reorderSubjects: async (courseId: string, orders: Array<{ subjectId: string; order: number }>) => {
    const response = await fetch(`${API_BASE_URL}/subjects/course/${courseId}/reorder`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify({ orders })
    });
    if (!response.ok) throw new Error('Failed to reorder subjects');
    return response.json();
  }
};

// Chapter API
export const chapterApi = {
  getChapters: async (filters?: { subjectId?: string; courseId?: string; isActive?: boolean }) => {
    const params = new URLSearchParams();
    if (filters?.subjectId) params.append('subjectId', filters.subjectId);
    if (filters?.courseId) params.append('courseId', filters.courseId);
    if (filters?.isActive !== undefined) params.append('isActive', String(filters.isActive));
    const queryString = params.toString();
    const url = `${API_BASE_URL}/chapters${queryString ? `?${queryString}` : ''}`;
    
    const response = await fetch(url, {
      method: 'GET',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to fetch chapters');
    return response.json();
  },

  getChaptersBySubject: async (subjectId: string) => {
    const response = await fetch(`${API_BASE_URL}/chapters/subject/${subjectId}`, {
      method: 'GET',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to fetch chapters');
    return response.json();
  },

  getChaptersByCourse: async (courseId: string) => {
    const response = await fetch(`${API_BASE_URL}/chapters/course/${courseId}`, {
      method: 'GET',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to fetch chapters');
    return response.json();
  },

  getChapterById: async (chapterId: string) => {
    const response = await fetch(`${API_BASE_URL}/chapters/${chapterId}`, {
      method: 'GET',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to fetch chapter');
    return response.json();
  },

  createChapter: async (chapterData: any) => {
    const response = await fetch(`${API_BASE_URL}/chapters`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(chapterData)
    });
    if (!response.ok) throw new Error('Failed to create chapter');
    return response.json();
  },

  updateChapter: async (chapterId: string, chapterData: any) => {
    const response = await fetch(`${API_BASE_URL}/chapters/${chapterId}`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(chapterData)
    });
    if (!response.ok) throw new Error('Failed to update chapter');
    return response.json();
  },

  deleteChapter: async (chapterId: string) => {
    const response = await fetch(`${API_BASE_URL}/chapters/${chapterId}`, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to delete chapter');
    return response.json();
  },

  reorderChapters: async (subjectId: string, orders: Array<{ chapterId: string; order: number }>) => {
    const response = await fetch(`${API_BASE_URL}/chapters/subject/${subjectId}/reorder`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify({ orders })
    });
    if (!response.ok) throw new Error('Failed to reorder chapters');
    return response.json();
  },

  // Content management
  addVideo: async (chapterId: string, videoData: { title: string; url: string; duration?: number; isRequired?: boolean }) => {
    const response = await fetch(`${API_BASE_URL}/chapters/${chapterId}/videos`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(videoData)
    });
    if (!response.ok) throw new Error('Failed to add video');
    return response.json();
  },

  removeVideo: async (chapterId: string, videoIndex: number) => {
    const response = await fetch(`${API_BASE_URL}/chapters/${chapterId}/videos/${videoIndex}`, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to remove video');
    return response.json();
  },

  addNote: async (chapterId: string, noteData: { title: string; content: string; attachmentUrl?: string }) => {
    const response = await fetch(`${API_BASE_URL}/chapters/${chapterId}/notes`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(noteData)
    });
    if (!response.ok) throw new Error('Failed to add note');
    return response.json();
  },

  removeNote: async (chapterId: string, noteIndex: number) => {
    const response = await fetch(`${API_BASE_URL}/chapters/${chapterId}/notes/${noteIndex}`, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to remove note');
    return response.json();
  }
};

// Topic API
export const topicApi = {
  getTopics: async (filters?: { chapterId?: string; subjectId?: string; courseId?: string; isActive?: boolean }) => {
    const params = new URLSearchParams();
    if (filters?.chapterId) params.append('chapterId', filters.chapterId);
    if (filters?.subjectId) params.append('subjectId', filters.subjectId);
    if (filters?.courseId) params.append('courseId', filters.courseId);
    if (filters?.isActive !== undefined) params.append('isActive', String(filters.isActive));
    const queryString = params.toString();
    const url = `${API_BASE_URL}/topics${queryString ? `?${queryString}` : ''}`;

    const response = await fetch(url, { method: 'GET', headers: getAuthHeaders() });
    if (!response.ok) throw new Error('Failed to fetch topics');
    return response.json();
  },

  getTopicsByChapter: async (chapterId: string) => {
    const response = await fetch(`${API_BASE_URL}/topics/chapter/${chapterId}`, {
      method: 'GET',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to fetch topics');
    return response.json();
  },

  getTopicById: async (topicId: string) => {
    const response = await fetch(`${API_BASE_URL}/topics/${topicId}`, {
      method: 'GET',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to fetch topic');
    return response.json();
  },

  createTopic: async (topicData: any) => {
    const response = await fetch(`${API_BASE_URL}/topics`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(topicData)
    });
    if (!response.ok) throw new Error('Failed to create topic');
    return response.json();
  },

  updateTopic: async (topicId: string, topicData: any) => {
    const response = await fetch(`${API_BASE_URL}/topics/${topicId}`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(topicData)
    });
    if (!response.ok) throw new Error('Failed to update topic');
    return response.json();
  },

  deleteTopic: async (topicId: string) => {
    const response = await fetch(`${API_BASE_URL}/topics/${topicId}`, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to delete topic');
    return response.json();
  }
};

// SubTopic API
export const subTopicApi = {
  getSubTopics: async (filters?: { topicId?: string; chapterId?: string; courseId?: string; isActive?: boolean }) => {
    const params = new URLSearchParams();
    if (filters?.topicId) params.append('topicId', filters.topicId);
    if (filters?.chapterId) params.append('chapterId', filters.chapterId);
    if (filters?.courseId) params.append('courseId', filters.courseId);
    if (filters?.isActive !== undefined) params.append('isActive', String(filters.isActive));
    const queryString = params.toString();
    const url = `${API_BASE_URL}/sub-topics${queryString ? `?${queryString}` : ''}`;

    const response = await fetch(url, { method: 'GET', headers: getAuthHeaders() });
    if (!response.ok) throw new Error('Failed to fetch sub-topics');
    return response.json();
  },

  getSubTopicsByTopic: async (topicId: string) => {
    const response = await fetch(`${API_BASE_URL}/sub-topics/topic/${topicId}`, {
      method: 'GET',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to fetch sub-topics');
    return response.json();
  },

  getSubTopicsByChapter: async (chapterId: string) => {
    const response = await fetch(`${API_BASE_URL}/sub-topics/chapter/${chapterId}`, {
      method: 'GET',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to fetch sub-topics');
    return response.json();
  },

  getSubTopicById: async (subTopicId: string) => {
    const response = await fetch(`${API_BASE_URL}/sub-topics/${subTopicId}`, {
      method: 'GET',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to fetch sub-topic');
    return response.json();
  },

  createSubTopic: async (subTopicData: any) => {
    const response = await fetch(`${API_BASE_URL}/sub-topics`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(subTopicData)
    });
    if (!response.ok) throw new Error('Failed to create sub-topic');
    return response.json();
  },

  updateSubTopic: async (subTopicId: string, subTopicData: any) => {
    const response = await fetch(`${API_BASE_URL}/sub-topics/${subTopicId}`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(subTopicData)
    });
    if (!response.ok) throw new Error('Failed to update sub-topic');
    return response.json();
  },

  deleteSubTopic: async (subTopicId: string) => {
    const response = await fetch(`${API_BASE_URL}/sub-topics/${subTopicId}`, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to delete sub-topic');
    return response.json();
  }
};

// Enrollment API
export const enrollmentApi = {
  enrollCourse: async (courseId: string) => {
    const response = await fetch(`${API_BASE_URL}/enrollments/enroll`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ courseId })
    });
    if (!response.ok) throw new Error('Failed to enroll');
    return response.json();
  },

  getMyEnrollments: async () => {
    const response = await fetch(`${API_BASE_URL}/enrollments/my-enrollments`, {
      method: 'GET',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to fetch enrollments');
    return response.json();
  },

  getCourseEnrollments: async (courseId: string) => {
    const response = await fetch(`${API_BASE_URL}/enrollments/${courseId}`, {
      method: 'GET',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to fetch enrollments');
    return response.json();
  }
};

// User API
export const userApi = {
  createUser: async (email: string, firstName: string, lastName: string, password: string, role: string, customRoleId?: string) => {
    const body: any = { email, firstName, lastName, password, role };
    if (customRoleId) body.customRoleId = customRoleId;
    const response = await fetch(`${API_BASE_URL}/users`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(body)
    });
    if (!response.ok) throw new Error('Failed to create user');
    return response.json();
  },

  /** `scope: 'lms'` leaves out CareerPilot-only members (the admin Users screen). Default: everyone. */
  getUsers: async (scope?: 'lms') => {
    const response = await fetch(`${API_BASE_URL}/users${scope ? `?scope=${scope}` : ''}`, {
      method: 'GET',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to fetch users');
    return response.json();
  },

  /**
   * Download the Users workbook.
   *
   * The filters the screen is showing are passed through, so an admin who narrowed to one batch
   * and pressed Export gets that batch. Exporting everything regardless would hand them a file
   * that silently disagrees with the list they were just looking at.
   */
  exportUsers: async (filters?: {
    search?: string; role?: string; status?: string; batchId?: string; scope?: 'lms';
  }) => {
    const qs = new URLSearchParams();
    if (filters?.scope) qs.set('scope', filters.scope);
    if (filters?.search?.trim()) qs.set('search', filters.search.trim());
    /* 'all' is the screen's way of saying "no filter"; it must not reach the server as a value. */
    if (filters?.role && filters.role !== 'all') qs.set('role', filters.role);
    if (filters?.status && filters.status !== 'all') qs.set('status', filters.status);
    if (filters?.batchId && filters.batchId !== 'all') qs.set('batchId', filters.batchId);
    const query = qs.toString();
    const response = await fetch(
      `${API_BASE_URL}/users/export${query ? `?${query}` : ''}`,
      { method: 'GET', headers: getAuthHeaders() },
    );
    if (!response.ok) throw new Error('Failed to export users');
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `users_export_${new Date().toISOString().split('T')[0]}.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  getUserById: async (userId: string) => {
    const response = await fetch(`${API_BASE_URL}/users/${userId}`, {
      method: 'GET',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to fetch user');
    return response.json();
  },

  updateUserRole: async (userId: string, role: string, customRoleId?: string | null) => {
    const response = await fetch(`${API_BASE_URL}/users/${userId}/role`, {
      method: 'PATCH',
      headers: getAuthHeaders(),
      body: JSON.stringify({ role, customRoleId: customRoleId || null })
    });
    if (!response.ok) throw new Error('Failed to update user role');
    return response.json();
  },

  activateUser: async (userId: string) => {
    const response = await fetch(`${API_BASE_URL}/users/${userId}/activate`, {
      method: 'PATCH',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to activate user');
    return response.json();
  },

  /** One status for several students at once. */
  setStudentStatusMany: async (body: { userIds: string[]; status: 'active' | 'inactive' | 'discontinued' | 'completed'; date?: string; reason?: string; note?: string }) => {
    const response = await fetch(`${API_BASE_URL}/users/bulk/student-status`, {
      method: 'PATCH',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(json.message || 'Failed to change status');
    return json;
  },

  /** Extend / change a student's LMS access end date; until=null goes back to the default window. */
  setStudentAccess: async (userId: string, body: { until: string | null; reason: string }) => {
    const response = await fetch(`${API_BASE_URL}/users/${userId}/access`, {
      method: 'PATCH',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(json.message || 'Failed to change access');
    return json;
  },

  setStudentStatus: async (userId: string, body: { status: 'active' | 'inactive' | 'discontinued' | 'completed'; date?: string; reason?: string; note?: string }) => {
    const response = await fetch(`${API_BASE_URL}/users/${userId}/student-status`, {
      method: 'PATCH',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(json.message || 'Failed to change status');
    return json;
  },

  deactivateUser: async (userId: string) => {
    const response = await fetch(`${API_BASE_URL}/users/${userId}/deactivate`, {
      method: 'PATCH',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to deactivate user');
    return response.json();
  },

  deleteUser: async (userId: string) => {
    const response = await fetch(`${API_BASE_URL}/users/${userId}`, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to delete user');
    return response.json();
  },

  /** A fresh 24-hour password-setup link for someone already invited (emailed; also returned to share). */
  resendInvite: async (userId: string): Promise<{ message: string; emailSent: boolean; emailError?: string | null; data: { email: string; setupLink: string; lastLoginAt: string | null } }> => {
    const response = await fetch(`${API_BASE_URL}/users/${userId}/resend-invite`, { method: 'POST', headers: getAuthHeaders() });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || 'Failed to resend the invite');
    return data;
  },

  inviteStudent: async (email: string, firstName: string, lastName: string, batchId?: string, role?: string, customRoleId?: string, mobileNumber?: string) => {
    const body: any = { email, firstName, lastName };
    if (batchId) body.batchId = batchId;
    if (role) body.role = role;
    if (customRoleId) body.customRoleId = customRoleId;
    if (mobileNumber) body.mobileNumber = mobileNumber;
    const response = await fetch(`${API_BASE_URL}/users/invite/student`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(body)
    });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.message || 'Failed to invite student');
    }
    // Return full response including email status
    return data;
  },

  updateProfile: async (userId: string, profileData: any) => {
    const response = await fetch(`${API_BASE_URL}/users/${userId}/profile`, {
      method: 'PATCH',
      headers: getAuthHeaders(),
      body: JSON.stringify(profileData)
    });
    if (!response.ok) throw new Error('Failed to update profile');
    return response.json();
  },

  bulkUploadStudents: async (data: { students: Array<{ email: string; firstName: string; lastName: string }>; batchId: string }) => {
    const response = await fetch(`${API_BASE_URL}/users/bulk-upload`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(data)
    });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.message || 'Failed to upload students');
    }
    return result;
  }
};

// Tenant API
export const tenantApi = {
  registerOrganization: async (data: {
    organizationName: string;
    firstName: string;
    lastName: string;
    email: string;
    password: string;
    studentFeatures?: Record<string, boolean>;
    modules?: Record<string, boolean>;
    type?: string;
    subscriptionPlan?: string;
  }) => {
    const response = await fetch(`${API_BASE_URL}/auth/register-organization`, {
      method: 'POST',
      // Creating an institute needs the platform administrator's login.
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('token') || ''}` },
      body: JSON.stringify(data)
    });
    const json = await response.json();
    if (!response.ok) throw new Error(json.message || 'Failed to create organization');
    return json;
  },

  getTenant: async (tenantId: string) => {
    const response = await fetch(`${API_BASE_URL}/tenants/${tenantId}`, {
      method: 'GET',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to fetch tenant');
    return response.json();
  },

  createTenant: async (name: string, slug: string, adminId: string) => {
    const response = await fetch(`${API_BASE_URL}/tenants`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ name, slug, adminId })
    });
    if (!response.ok) throw new Error('Failed to create tenant');
    return response.json();
  },

  generateInviteLink: async (tenantId: string) => {
    const response = await fetch(`${API_BASE_URL}/tenants/${tenantId}/invite-link`, {
      method: 'GET',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to generate invite link');
    return response.json();
  },

  getStudentFeatures: async (tenantId: string) => {
    const response = await fetch(`${API_BASE_URL}/tenants/${tenantId}/student-features`, {
      method: 'GET',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to fetch student features');
    return response.json();
  },

  updateStudentFeatures: async (tenantId: string, features: { [key: string]: boolean }) => {
    const response = await fetch(`${API_BASE_URL}/tenants/${tenantId}/student-features`, {
      method: 'PATCH',
      headers: getAuthHeaders(),
      body: JSON.stringify(features)
    });
    if (!response.ok) throw new Error('Failed to update student features');
    return response.json();
  },

  /** The CareerPilot student's menu: which items the admin has left on (true) or hidden (false). */
  getCareerPilotFeatures: async (tenantId: string) => {
    const response = await fetch(`${API_BASE_URL}/tenants/${tenantId}/career-pilot-features`, { method: 'GET', headers: getAuthHeaders() });
    if (!response.ok) throw new Error('Failed to fetch CareerPilot features');
    return response.json();
  },

  updateCareerPilotFeatures: async (tenantId: string, features: { [key: string]: boolean }) => {
    const response = await fetch(`${API_BASE_URL}/tenants/${tenantId}/career-pilot-features`, {
      method: 'PATCH',
      headers: getAuthHeaders(),
      body: JSON.stringify(features)
    });
    if (!response.ok) throw new Error('Failed to update CareerPilot features');
    return response.json();
  },

  updateTenant: async (tenantId: string, data: Record<string, any>) =>
    authenticatedFetch(`${API_BASE_URL}/tenants/${tenantId}`, {
      method: 'PATCH',
      body: JSON.stringify(data)
    }),

  listTenants: async () =>
    authenticatedFetch(`${API_BASE_URL}/tenants`),

  getTenantModules: async (tenantId: string) =>
    authenticatedFetch(`${API_BASE_URL}/tenants/${tenantId}/modules`),

  updateTenantModules: async (tenantId: string, modules: object) =>
    authenticatedFetch(`${API_BASE_URL}/tenants/${tenantId}/modules`, {
      method: 'PATCH',
      body: JSON.stringify(modules)
    })
};

// Role API
export const roleApi = {
  getRoles: async () => {
    const response = await fetch(`${API_BASE_URL}/roles`, {
      method: 'GET',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to fetch roles');
    return response.json();
  },

  getAvailablePermissions: async () => {
    const response = await fetch(`${API_BASE_URL}/roles/permissions/available`, {
      method: 'GET',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to fetch permissions');
    return response.json();
  },

  getRoleById: async (roleId: string) => {
    const response = await fetch(`${API_BASE_URL}/roles/${roleId}`, {
      method: 'GET',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to fetch role');
    return response.json();
  },

  createRole: async (name: string, permissions: string[], description?: string, leadAccess?: LeadAccessSetting) => {
    const response = await fetch(`${API_BASE_URL}/roles`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ name, permissions, description, ...(leadAccess ? { leadAccess } : {}) })
    });
    if (!response.ok) throw new Error((await response.json().catch(() => null))?.message || 'Failed to create role');
    return response.json();
  },

  updateRole: async (roleId: string, data: { name?: string; description?: string; permissions?: string[]; leadAccess?: LeadAccessSetting }) => {
    const response = await fetch(`${API_BASE_URL}/roles/${roleId}`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(data)
    });
    if (!response.ok) throw new Error((await response.json().catch(() => null))?.message || 'Failed to update role');
    return response.json();
  },

  /** Lead access picker: every campaign leads came from, newest first, with lead counts. */
  getLeadAccessCampaigns: async (q = '', fresh = false): Promise<{ data: LeadCampaignOption[]; meta?: { ok: boolean; message?: string; campaigns?: number } }> => {
    const response = await fetch(`${API_BASE_URL}/roles/lead-access/campaigns?q=${encodeURIComponent(q)}${fresh ? '&fresh=1' : ''}`, { headers: getAuthHeaders() });
    if (!response.ok) throw new Error((await response.json().catch(() => null))?.message || 'Could not load campaigns');
    return response.json();
  },

  /** How many leads a campaign choice shows, before saving. */
  previewLeadAccess: async (body: { campaigns: { key: string; name: string }[]; prefixes: string[] }): Promise<{ data: { leads: number } }> => {
    const response = await fetch(`${API_BASE_URL}/roles/lead-access/preview`, { method: 'POST', headers: getAuthHeaders(), body: JSON.stringify(body) });
    if (!response.ok) throw new Error((await response.json().catch(() => null))?.message || 'Could not count leads');
    return response.json();
  },

  deleteRole: async (roleId: string) => {
    const response = await fetch(`${API_BASE_URL}/roles/${roleId}`, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to delete role');
    return response.json();
  },

  addPermissions: async (roleId: string, permissions: string[]) => {
    const response = await fetch(`${API_BASE_URL}/roles/${roleId}/permissions`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ permissions })
    });
    if (!response.ok) throw new Error('Failed to add permissions');
    return response.json();
  },

  removePermissions: async (roleId: string, permissions: string[]) => {
    const response = await fetch(`${API_BASE_URL}/roles/${roleId}/permissions`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
      body: JSON.stringify({ permissions })
    });
    if (!response.ok) throw new Error('Failed to remove permissions');
    return response.json();
  }
};

// Batch API
const batchJson = async (r: Response, fallback: string) => {
  const json = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(json.message || fallback);
  return json.data;
};
export const batchApi = {
  /** Closing a batch (Batches → Close batch). */
  closePreview: async (batchId: string) =>
    batchJson(await fetch(`${API_BASE_URL}/batches/${batchId}/close-preview`, { headers: getAuthHeaders() }), 'Failed to load the batch'),
  closeBatch: async (batchId: string, body: { closedOn?: string; notes?: string; discountedCount?: number | null; actions: Record<string, 'complete' | 'move' | 'keep'>; moveTo?: string }) =>
    batchJson(await fetch(`${API_BASE_URL}/batches/${batchId}/close`, { method: 'POST', headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), 'Failed to close the batch'),
  reopenBatch: async (batchId: string) =>
    batchJson(await fetch(`${API_BASE_URL}/batches/${batchId}/reopen`, { method: 'POST', headers: getAuthHeaders() }), 'Failed to reopen the batch'),
  closedBatches: async () =>
    batchJson(await fetch(`${API_BASE_URL}/batches/closed/list`, { headers: getAuthHeaders() }), 'Failed to load closed batches'),
  getBatches: async () => {
    const response = await fetch(`${API_BASE_URL}/batches`, {
      method: 'GET',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to fetch batches');
    return response.json();
  },

  getBatchById: async (batchId: string) => {
    const response = await fetch(`${API_BASE_URL}/batches/${batchId}`, {
      method: 'GET',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to fetch batch');
    return response.json();
  },

  createBatch: async (data: {
    name: string;
    startDate: string;
    endDate: string;
    timings: Array<{ day: string; startTime: string; endTime: string }>;
    instructors: string[];
    capacity?: number;
  }) => {
    const response = await fetch(`${API_BASE_URL}/batches`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(data)
    });
    if (!response.ok) throw new Error('Failed to create batch');
    return response.json();
  },

  updateBatch: async (batchId: string, data: any) => {
    const response = await fetch(`${API_BASE_URL}/batches/${batchId}`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(data)
    });
    if (!response.ok) throw new Error('Failed to update batch');
    return response.json();
  },

  deleteBatch: async (batchId: string) => {
    const response = await fetch(`${API_BASE_URL}/batches/${batchId}`, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to delete batch');
    return response.json();
  },

  deactivateBatch: async (batchId: string) => {
    const response = await fetch(`${API_BASE_URL}/batches/${batchId}/deactivate`, {
      method: 'PATCH',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to deactivate batch');
    return response.json();
  },

  activateBatch: async (batchId: string) => {
    const response = await fetch(`${API_BASE_URL}/batches/${batchId}/activate`, {
      method: 'PATCH',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to activate batch');
    return response.json();
  },

  addInstructor: async (batchId: string, instructorId: string) => {
    const response = await fetch(`${API_BASE_URL}/batches/${batchId}/instructors`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ instructorId })
    });
    if (!response.ok) throw new Error('Failed to add instructor');
    return response.json();
  },

  removeInstructor: async (batchId: string, instructorId: string) => {
    const response = await fetch(`${API_BASE_URL}/batches/${batchId}/instructors`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
      body: JSON.stringify({ instructorId })
    });
    if (!response.ok) throw new Error('Failed to remove instructor');
    return response.json();
  },

  // Set which student-features a batch turns off (admin)
  updateBatchModules: async (batchId: string, disabledFeatures: string[]) => {
    const response = await fetch(`${API_BASE_URL}/batches/${batchId}/modules`, {
      method: 'PATCH',
      headers: getAuthHeaders(),
      body: JSON.stringify({ disabledFeatures })
    });
    if (!response.ok) throw new Error('Failed to update batch modules');
    return response.json();
  },

  // Placement batch: settings + members drawn from other batches (home batch unchanged)
  getPlacement: async (batchId: string) => {
    const response = await fetch(`${API_BASE_URL}/batches/${batchId}/placement`, { headers: getAuthHeaders() });
    const json = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(json.message || 'Failed to load placement settings');
    return json;
  },
  updatePlacement: async (batchId: string, body: { kind: 'regular' | 'placement'; takesOverLabs: string[] }) => {
    const response = await fetch(`${API_BASE_URL}/batches/${batchId}/placement`, {
      method: 'PATCH', headers: getAuthHeaders(), body: JSON.stringify(body),
    });
    const json = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(json.message || 'Failed to save placement settings');
    return json;
  },
  changePlacementMembers: async (batchId: string, studentIds: string[], add: boolean) => {
    const response = await fetch(`${API_BASE_URL}/batches/${batchId}/members`, {
      method: add ? 'POST' : 'DELETE', headers: getAuthHeaders(), body: JSON.stringify({ studentIds }),
    });
    const json = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(json.message || 'Failed to update members');
    return json;
  },

  // Disabled-feature set for the requesting student's own batch (for menu gating)
  getMyBatchModules: async () => {
    const response = await fetch(`${API_BASE_URL}/batches/my/modules`, {
      method: 'GET',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to fetch batch modules');
    return response.json();
  }
};

// Weekly Report API (admin)
export const weeklyReportApi = {
  getBatches: async () => {
    const r = await fetch(`${API_BASE_URL}/weekly-reports/batches`, { headers: getAuthHeaders() });
    if (!r.ok) throw new Error('Failed to load batches');
    return r.json();
  },
  getSummaries: async (batchId: string, weekStart: string) => {
    const r = await fetch(`${API_BASE_URL}/weekly-reports/summaries?batchId=${batchId}&weekStart=${weekStart}`, { headers: getAuthHeaders() });
    if (!r.ok) throw new Error('Failed to load summaries');
    return r.json();
  },
  getStudentReport: async (studentId: string, weekStart: string) => {
    const r = await fetch(`${API_BASE_URL}/weekly-reports/student/${studentId}?weekStart=${weekStart}`, { headers: getAuthHeaders() });
    if (!r.ok) throw new Error('Failed to load report');
    return r.json();
  },
  getStudentPreview: async (studentId: string, weekStart: string) => {
    const r = await fetch(`${API_BASE_URL}/weekly-reports/student/${studentId}/preview?weekStart=${weekStart}`, { headers: getAuthHeaders() });
    if (!r.ok) throw new Error('Failed to render preview');
    return r.json();
  },
  sendToStudent: async (studentId: string, weekStart: string, channels: ('email' | 'whatsapp')[] = ['email']) => {
    const r = await fetch(`${API_BASE_URL}/weekly-reports/send`, {
      method: 'POST', headers: getAuthHeaders(), body: JSON.stringify({ studentId, weekStart, channels }),
    });
    const data = await r.json();
    if (!r.ok) throw new Error(data.message || 'Failed to send');
    return data;
  },
  sendToBatch: async (batchId: string, weekStart: string, channels: ('email' | 'whatsapp')[] = ['email']) => {
    const r = await fetch(`${API_BASE_URL}/weekly-reports/send-batch`, {
      method: 'POST', headers: getAuthHeaders(), body: JSON.stringify({ batchId, weekStart, channels }),
    });
    const data = await r.json();
    if (!r.ok) throw new Error(data.message || 'Failed to send');
    return data;
  },
  /** The ticked batches, for a week ({ weekStart }) or custom dates ({ from, to }). 2026-12-19 */
  sendToBatches: async (batchIds: string[], period: { weekStart?: string; from?: string; to?: string }, channels: ('email' | 'whatsapp')[] = ['email']) => {
    const r = await fetch(`${API_BASE_URL}/weekly-reports/send-batches`, {
      method: 'POST', headers: getAuthHeaders(), body: JSON.stringify({ batchIds, ...period, channels }),
    });
    const data = await r.json();
    if (!r.ok) throw new Error(data.message || 'Failed to send');
    return data;
  },
  /** One student's report for custom dates. */
  sendPeriodToStudent: async (studentId: string, from: string, to: string, channels: ('email' | 'whatsapp')[] = ['email']) => {
    const r = await fetch(`${API_BASE_URL}/weekly-reports/send`, {
      method: 'POST', headers: getAuthHeaders(), body: JSON.stringify({ studentId, from, to, channels }),
    });
    const data = await r.json();
    if (!r.ok) throw new Error(data.message || 'Failed to send');
    return data;
  },
  estimateBatches: async (batchIds: string[]) => {
    const r = await fetch(`${API_BASE_URL}/weekly-reports/estimate?batchIds=${batchIds.map(encodeURIComponent).join(',')}`, { headers: getAuthHeaders() });
    const data = await r.json();
    if (!r.ok) throw new Error(data.message || 'Failed to estimate');
    return data.data as { students: number; withEmail: number; withPhone: number; whatsappTemplateReady: boolean; costPerMessageInr: number; whatsappCostInr: number };
  },
  sendToAll: async (weekStart: string, channels: ('email' | 'whatsapp')[] = ['email']) => {
    const r = await fetch(`${API_BASE_URL}/weekly-reports/send-all`, {
      method: 'POST', headers: getAuthHeaders(), body: JSON.stringify({ weekStart, channels }),
    });
    const data = await r.json();
    if (!r.ok) throw new Error(data.message || 'Failed to send');
    return data;
  },
  getSettings: async () => {
    const r = await fetch(`${API_BASE_URL}/weekly-reports/settings`, { headers: getAuthHeaders() });
    const data = await r.json();
    if (!r.ok) throw new Error(data.message || 'Failed to load settings');
    return data.data as {
      autoSend: boolean; channels: ('email' | 'whatsapp')[]; lastAutoWeek: string | null; lastAutoAt: string | null;
      lastAutoResult: { sent: number; failed: number; skippedEmpty: number; skippedAlreadySent: number } | null;
      whatsappTemplateReady: boolean; autoBatchIds: string[];
    };
  },
  /** autoBatchIds: only these batches get the Monday report; [] = every active batch. Left out = unchanged. */
  updateSettings: async (autoSend: boolean, channels: ('email' | 'whatsapp')[], autoBatchIds?: string[]) => {
    const r = await fetch(`${API_BASE_URL}/weekly-reports/settings`, {
      method: 'PUT', headers: getAuthHeaders(), body: JSON.stringify({ autoSend, channels, autoBatchIds }),
    });
    const data = await r.json();
    if (!r.ok) throw new Error(data.message || 'Failed to save');
    return data;
  },
  // ── Custom-range report ──
  searchStudents: async (q: string) => {
    const r = await fetch(`${API_BASE_URL}/weekly-reports/students?q=${encodeURIComponent(q)}`, { headers: getAuthHeaders() });
    const data = await r.json();
    if (!r.ok) throw new Error(data.message || 'Failed to search');
    return data.data as { id: string; name: string; email: string; batchName: string }[];
  },
  periodStudent: async (studentId: string, from: string, to: string, copy: 'staff' | 'student') => {
    const r = await fetch(`${API_BASE_URL}/weekly-reports/period/student/${studentId}?from=${from}&to=${to}&copy=${copy}`, { headers: getAuthHeaders() });
    const data = await r.json();
    if (!r.ok) throw new Error(data.message || 'Failed to build the report');
    return data.data;
  },
  periodBatch: async (batchId: string, from: string, to: string) => {
    const r = await fetch(`${API_BASE_URL}/weekly-reports/period/batch?batchId=${batchId}&from=${from}&to=${to}`, { headers: getAuthHeaders() });
    const data = await r.json();
    if (!r.ok) throw new Error(data.message || 'Failed to build the batch report');
    return data.data as { label: string; students: any[] };
  },
  /** Excel for everyone: start building (scope 'all' or a batch id), poll, then download. */
  startExport: async (scope: string, from: string, to: string) => {
    const r = await fetch(`${API_BASE_URL}/weekly-reports/period/export`, {
      method: 'POST', headers: getAuthHeaders(), body: JSON.stringify({ scope, from, to }),
    });
    const data = await r.json();
    if (!r.ok) throw new Error(data.message || 'Could not start the export');
    return data.data as { id: string; status: string; done: number; total: number };
  },
  exportStatus: async (id: string) => {
    const r = await fetch(`${API_BASE_URL}/weekly-reports/period/export/${id}`, { headers: getAuthHeaders() });
    const data = await r.json();
    if (!r.ok) throw new Error(data.message || 'Could not read the export');
    return data.data as { id: string; status: 'running' | 'done' | 'failed'; done: number; total: number; fileName: string; error: string; scopeName: string };
  },
  downloadExport: async (id: string) => {
    const r = await fetch(`${API_BASE_URL}/weekly-reports/period/export/${id}/file`, { headers: getAuthHeaders() });
    if (!r.ok) {
      let msg = 'Download failed';
      try { msg = (await r.json()).message || msg; } catch { /* not JSON */ }
      throw new Error(msg);
    }
    const blob = await r.blob();
    const name = /filename="([^"]+)"/.exec(r.headers.get('Content-Disposition') || '')?.[1] || 'progress-report.xlsx';
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return name;
  },
  /** Downloads the PDF or Excel file of a student's custom-range report. */
  downloadPeriod: async (studentId: string, from: string, to: string, copy: 'staff' | 'student', format: 'pdf' | 'xlsx') => {
    const r = await fetch(`${API_BASE_URL}/weekly-reports/period/student/${studentId}?from=${from}&to=${to}&copy=${copy}&format=${format}`, { headers: getAuthHeaders() });
    if (!r.ok) {
      let msg = 'Download failed';
      try { msg = (await r.json()).message || msg; } catch { /* not JSON */ }
      throw new Error(msg);
    }
    const blob = await r.blob();
    const name = /filename="([^"]+)"/.exec(r.headers.get('Content-Disposition') || '')?.[1] || `report.${format}`;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
  /** batchId 'all' = every active batch. */
  estimate: async (batchId: string) => {
    const r = await fetch(`${API_BASE_URL}/weekly-reports/estimate?batchId=${batchId}`, { headers: getAuthHeaders() });
    const data = await r.json();
    if (!r.ok) throw new Error(data.message || 'Failed to estimate');
    return data.data as { students: number; withEmail: number; withPhone: number; whatsappTemplateReady: boolean; costPerMessageInr: number; whatsappCostInr: number };
  },
};

// Attendance API
export const attendanceApi = {
  markAttendance: async (data: {
    studentId: string;
    batchId: string;
    date: string;
    inTime?: string;
    outTime?: string;
    status: 'present' | 'absent' | 'leave';
    remarks?: string;
  }) => {
    try {
      const response = await fetch(`${API_BASE_URL}/attendance`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(data)
      });
      
      const responseData = await response.json().catch(() => ({}));
      
      if (!response.ok) {
        const errorMsg = responseData?.message || responseData?.error || 'Failed to mark attendance';
        throw new Error(errorMsg);
      }
      
      return responseData;
    } catch (error: any) {
      console.error('[API] markAttendance error:', error);
      throw error;
    }
  },

  getStudentAttendance: async (studentId: string, startDate?: string, endDate?: string) => {
    try {
      let url = `${API_BASE_URL}/attendance/student/${studentId}`;
      const params = new URLSearchParams();
      if (startDate) params.append('startDate', startDate);
      if (endDate) params.append('endDate', endDate);
      if (params.toString()) url += `?${params.toString()}`;

      const response = await fetch(url, {
        method: 'GET',
        headers: getAuthHeaders()
      });
      
      const responseData = await response.json().catch(() => ({}));
      
      if (!response.ok) {
        const errorMsg = responseData?.message || responseData?.error || 'Failed to fetch student attendance';
        throw new Error(errorMsg);
      }
      
      return responseData;
    } catch (error: any) {
      console.error('[API] getStudentAttendance error:', error);
      throw error;
    }
  },

  getBatchAttendance: async (batchId: string, date?: string) => {
    try {
      let url = `${API_BASE_URL}/attendance/batch/${batchId}/date`;
      if (date) url += `?date=${date}`;

      const response = await fetch(url, {
        method: 'GET',
        headers: getAuthHeaders()
      });
      
      const responseData = await response.json().catch(() => ({}));
      
      if (!response.ok) {
        const errorMsg = responseData?.message || responseData?.error || 'Failed to fetch batch attendance';
        throw new Error(errorMsg);
      }
      
      return responseData;
    } catch (error: any) {
      console.error('[API] getBatchAttendance error:', error);
      throw error;
    }
  },

  getBatchAttendanceSummary: async (batchId: string) => {
    const response = await fetch(`${API_BASE_URL}/attendance/batch/${batchId}/summary`, {
      method: 'GET',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to fetch batch attendance summary');
    return response.json();
  },

  getStudentAttendanceSummary: async (studentId: string, batchId?: string) => {
    let url = `${API_BASE_URL}/attendance/student/${studentId}/summary`;
    if (batchId) url += `?batchId=${batchId}`;

    const response = await fetch(url, {
      method: 'GET',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to fetch student attendance summary');
    return response.json();
  },

  getAttendanceByDateRange: async (batchId: string, startDate: string, endDate: string) => {
    const url = `${API_BASE_URL}/attendance/range?batchId=${batchId}&startDate=${startDate}&endDate=${endDate}`;

    const response = await fetch(url, {
      method: 'GET',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to fetch attendance records');
    return response.json();
  },

  deleteAttendance: async (attendanceId: string) => {
    const response = await fetch(`${API_BASE_URL}/attendance/${attendanceId}`, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });
    if (!response.ok) throw new Error('Failed to delete attendance record');
    return response.json();
  }
};

// Quiz API
export const quizApi = {
  // Quiz CRUD
  createQuiz: async (quizData: any) => {
    return authenticatedFetch(`${API_BASE_URL}/quizzes`, {
      method: 'POST',
      body: JSON.stringify(quizData)
    });
  },

  getQuizzes: async () => {
    return authenticatedFetch(`${API_BASE_URL}/quizzes/instructor`, {
      method: 'GET'
    });
  },

  getQuizById: async (quizId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/quizzes/${quizId}`, {
      method: 'GET'
    });
  },

  getQuizzesByChapter: async (chapterId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/quizzes/chapter/${chapterId}`, {
      method: 'GET'
    });
  },

  updateQuiz: async (quizId: string, updateData: any) => {
    return authenticatedFetch(`${API_BASE_URL}/quizzes/${quizId}`, {
      method: 'PUT',
      body: JSON.stringify(updateData)
    });
  },

  deleteQuiz: async (quizId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/quizzes/${quizId}`, {
      method: 'DELETE'
    });
  },

  getAvailableQuizzes: async () => {
    return authenticatedFetch(`${API_BASE_URL}/quizzes/student/available`, {
      method: 'GET'
    });
  },

  checkQuizAccess: async (quizId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/quizzes/${quizId}/access`, {
      method: 'GET'
    });
  },

  checkQuizAvailability: async (quizId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/quizzes/${quizId}/availability`, {
      method: 'GET'
    });
  },

  // Quiz Attempt
  startAttempt: async (quizId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/quizzes/${quizId}/start`, {
      method: 'POST',
      body: JSON.stringify({})
    });
  },

  getQuestions: async (quizId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/quizzes/${quizId}/questions`, {
      method: 'GET'
    });
  },

  submitAttempt: async (quizId: string, attemptId: string, answers: any[]) => {
    return authenticatedFetch(
      `${API_BASE_URL}/quizzes/${quizId}/attempt/${attemptId}/submit`,
      {
        method: 'POST',
        body: JSON.stringify({ answers })
      }
    );
  },

  getResults: async (attemptId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/quizzes/attempt/${attemptId}/results`, {
      method: 'GET'
    });
  },

  getLatestAttempt: async (quizId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/quizzes/${quizId}/attempts/latest`, {
      method: 'GET'
    });
  },

  getStudentAttemptResults: async (attemptId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/quizzes/attempt/${attemptId}/student-results`, {
      method: 'GET'
    });
  },

  // Admin/instructor: any student's attempt breakdown (right/wrong + correct answers).
  getAdminAttemptResults: async (attemptId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/quizzes/attempt/${attemptId}/admin-results`, {
      method: 'GET'
    });
  },

  getNonAttendees: async (quizId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/quizzes/${quizId}/non-attendees`, { method: 'GET' });
  },
  /** Quiz Reports → Done / Not done: who submitted (one try is enough) and who did not. */
  getDoneReport: async (quizId: string) => authenticatedFetch(`${API_BASE_URL}/quizzes/${quizId}/done-report`, { method: 'GET' }),

  reassignNonAttendees: async (quizId: string, extendDays = 0) => {
    return authenticatedFetch(`${API_BASE_URL}/quizzes/${quizId}/reassign-non-attendees`, {
      method: 'POST',
      body: JSON.stringify({ extendDays })
    });
  },

  // Questions
  createQuestion: async (quizId: string, questionData: any) => {
    // Map frontend field names to backend field names
    const mappedData = {
      ...questionData,
      question: questionData.questionText,
      difficultyLevel: questionData.difficulty
    };
    delete mappedData.questionText;
    delete mappedData.difficulty;
    
    return authenticatedFetch(`${API_BASE_URL}/quizzes/${quizId}/questions`, {
      method: 'POST',
      body: JSON.stringify(mappedData)
    });
  },

  getQuestionsWithAnswers: async (quizId: string) => {
    return authenticatedFetch(
      `${API_BASE_URL}/quizzes/${quizId}/questions/list?includeAnswers=true`,
      {
        method: 'GET'
      }
    );
  },

  getQuestionsWithoutAnswers: async (quizId: string) => {
    return authenticatedFetch(
      `${API_BASE_URL}/quizzes/${quizId}/questions/list?includeAnswers=false`,
      {
        method: 'GET'
      }
    );
  },

  uploadRecording: async (quizId: string, attemptId: string, formData: FormData) => {
    const token = localStorage.getItem('token');
    const tenantId = localStorage.getItem('tenantId');
    const res = await fetch(`${API_BASE_URL}/quizzes/${quizId}/attempt/${attemptId}/recording`, {
      method: 'POST',
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(tenantId ? { 'X-Tenant-Id': tenantId } : {})
        // Note: do NOT set Content-Type — browser sets multipart boundary automatically
      },
      body: formData
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ message: 'Upload failed' }));
      throw new Error(err.message || 'Failed to upload recording');
    }
    return res.json();
  },

  updateQuestion: async (quizId: string, questionId: string, updateData: any) => {
    // Map frontend field names to backend field names
    const mappedData = {
      ...updateData,
      question: updateData.questionText,
      difficultyLevel: updateData.difficulty
    };
    delete mappedData.questionText;
    delete mappedData.difficulty;
    
    return authenticatedFetch(
      `${API_BASE_URL}/quizzes/${quizId}/questions/${questionId}`,
      {
        method: 'PUT',
        body: JSON.stringify(mappedData)
      }
    );
  },

  deleteQuestion: async (quizId: string, questionId: string) => {
    return authenticatedFetch(
      `${API_BASE_URL}/quizzes/${quizId}/questions/${questionId}`,
      {
        method: 'DELETE'
      }
    );
  },

  bulkCreateQuestions: async (quizId: string, questions: any[]) => {
    // Map frontend field names to backend field names for each question
    const mappedQuestions = questions.map(q => ({
      ...q,
      question: q.questionText,
      difficultyLevel: q.difficulty
    })).map(q => {
      delete q.questionText;
      delete q.difficulty;
      return q;
    });
    
    return authenticatedFetch(`${API_BASE_URL}/quizzes/${quizId}/questions/bulk`, {
      method: 'POST',
      body: JSON.stringify({ questions: mappedQuestions })
    });
  },

  // ========== QUESTION BANK METHODS ==========

  // Create a question in the Question Bank
  createQuestionBankQuestion: async (questionData: any) => {
    return authenticatedFetch(`${API_BASE_URL}/questions/bank/create`, {
      method: 'POST',
      body: JSON.stringify(questionData)
    });
  },

  // Get all questions in the Question Bank
  getQuestionBank: async (filters?: { tags?: string[]; difficulty?: string; type?: string; source?: string; search?: string }) => {
    const params = new URLSearchParams();
    if (filters?.tags?.length) params.append('tags', filters.tags.join(','));
    if (filters?.difficulty) params.append('difficulty', filters.difficulty);
    if (filters?.type) params.append('type', filters.type);
    if (filters?.source) params.append('source', filters.source);
    if (filters?.search) params.append('search', filters.search);

    const queryString = params.toString();
    const url = `${API_BASE_URL}/questions/bank/list${queryString ? `?${queryString}` : ''}`;

    return authenticatedFetch(url, { method: 'GET' });
  },

  // Search questions in the Question Bank
  searchQuestions: async (searchTerm: string) => {
    return authenticatedFetch(`${API_BASE_URL}/questions/bank/search?q=${encodeURIComponent(searchTerm)}`, {
      method: 'GET'
    });
  },

  // Get questions by specific tags
  getQuestionsByTags: async (tags: string[]) => {
    return authenticatedFetch(
      `${API_BASE_URL}/questions/bank/tags?tags=${tags.join(',')}`,
      { method: 'GET' }
    );
  },

  // Get all available tags
  getAllTags: async () => {
    return authenticatedFetch(`${API_BASE_URL}/questions/bank/all-tags`, {
      method: 'GET'
    });
  },

  // Check for duplicate questions
  checkDuplicate: async (questionText: string) => {
    return authenticatedFetch(`${API_BASE_URL}/questions/bank/check-duplicate`, {
      method: 'POST',
      body: JSON.stringify({ questionText })
    });
  },

  // Get Question Bank statistics
  getQuestionBankStats: async () => {
    return authenticatedFetch(`${API_BASE_URL}/questions/bank/stats`, {
      method: 'GET'
    });
  },

  // Update a question in the Question Bank
  updateQuestionBankQuestion: async (questionId: string, updateData: any) => {
    return authenticatedFetch(`${API_BASE_URL}/questions/bank/${questionId}`, {
      method: 'PUT',
      body: JSON.stringify(updateData)
    });
  },

  // Delete a question from the Question Bank
  deleteQuestionBankQuestion: async (questionId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/questions/bank/${questionId}`, {
      method: 'DELETE'
    });
  },

  // Generate questions using AI
  generateAIQuestions: async (params: { topic: string; type: string; difficulty: string; count: number }) => {
    return authenticatedFetch(`${API_BASE_URL}/questions/bank/generate`, {
      method: 'POST',
      body: JSON.stringify(params)
    });
  },

  // Preview (dryRun) or remove duplicate bank questions
  dedupeQuestionBank: async (dryRun = true) => {
    return authenticatedFetch(`${API_BASE_URL}/questions/bank/dedupe?dryRun=${dryRun}`, {
      method: 'POST'
    });
  },

  // Mark a question as duplicate
  markAsDuplicate: async (questionId: string, duplicateOfId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/questions/bank/${questionId}/mark-duplicate`, {
      method: 'POST',
      body: JSON.stringify({ duplicateOfId })
    });
  },

  // ========== QUESTION LINKING TO QUIZ ==========

  // Link multiple questions from Question Bank to a quiz
  linkQuestionsToQuiz: async (quizId: string, questionIds: string[]) => {
    return authenticatedFetch(`${API_BASE_URL}/quizzes/${quizId}/link-questions`, {
      method: 'POST',
      body: JSON.stringify({ questionIds })
    });
  },

  // Clone an existing quiz into a new quiz for a different batch
  cloneQuiz: async (quizId: string, data: { title: string; startDate: string; endDate: string; startTime: string; endTime: string; selectedBatches?: string[]; selectedStudents?: string[]; accessibleTo?: string }) => {
    return authenticatedFetch(`${API_BASE_URL}/quizzes/${quizId}/clone`, {
      method: 'POST',
      body: JSON.stringify(data)
    });
  },

  // Add a single question to a quiz
  addQuestionToQuiz: async (quizId: string, questionId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/quizzes/${quizId}/add-question/${questionId}`, {
      method: 'POST',
      body: JSON.stringify({})
    });
  },

  // Remove a single question from a quiz
  removeQuestionFromQuiz: async (quizId: string, questionId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/quizzes/${quizId}/remove-question/${questionId}`, {
      method: 'DELETE'
    });
  },

  // Remove all questions from a quiz
  removeAllQuestionsFromQuiz: async (quizId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/quizzes/${quizId}/remove-all-questions`, {
      method: 'DELETE'
    });
  },

  // Get available questions from Question Bank for linking to a quiz
  getAvailableQuestions: async (quizId: string, filters?: { difficulty?: string; type?: string; tags?: string[]; source?: string; subject?: string; topic?: string; dateFrom?: string; dateTo?: string }) => {
    const params = new URLSearchParams();
    if (filters?.difficulty) params.append('difficulty', filters.difficulty);
    if (filters?.type) params.append('type', filters.type);
    if (filters?.tags?.length) params.append('tags', filters.tags.join(','));
    if (filters?.source) params.append('source', filters.source);
    if (filters?.subject) params.append('subject', filters.subject);
    if (filters?.topic) params.append('topic', filters.topic);
    if (filters?.dateFrom) params.append('dateFrom', filters.dateFrom);
    if (filters?.dateTo) params.append('dateTo', filters.dateTo);

    const queryString = params.toString();
    const url = `${API_BASE_URL}/quizzes/${quizId}/available-questions${queryString ? `?${queryString}` : ''}`;

    return authenticatedFetch(url, { method: 'GET' });
  },

  // ========== ARCHIVING ==========

  getArchivedQuizzes: async () => {
    return authenticatedFetch(`${API_BASE_URL}/quizzes/archived`, { method: 'GET' });
  },

  archiveQuiz: async (quizId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/quizzes/${quizId}/archive`, { method: 'PATCH' });
  },

  unarchiveQuiz: async (quizId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/quizzes/${quizId}/unarchive`, { method: 'PATCH' });
  },

  // ========== QUIZ REPORTS ==========

  // Get quiz report summary
  getQuizReportSummary: async (quizId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/quizzes/${quizId}/report/summary`, {
      method: 'GET'
    });
  },

  // Get all quiz attempts
  getQuizAttempts: async (quizId: string, page?: number, limit?: number) => {
    const params = new URLSearchParams();
    if (page) params.append('page', page.toString());
    if (limit) params.append('limit', limit.toString());

    const queryString = params.toString();
    return authenticatedFetch(
      `${API_BASE_URL}/quizzes/${quizId}/report/attempts${queryString ? `?${queryString}` : ''}`,
      { method: 'GET' }
    );
  },

  // Get student performance report
  getStudentPerformanceReport: async (quizId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/quizzes/${quizId}/report/student-performance`, {
      method: 'GET'
    });
  },

  // Get question analytics
  getQuestionAnalytics: async (quizId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/quizzes/${quizId}/report/question-analytics`, {
      method: 'GET'
    });
  },

  // Get complete quiz report
  getCompleteQuizReport: async (quizId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/quizzes/${quizId}/report/complete`, {
      method: 'GET'
    });
  },

  // Export quiz report as CSV
  exportQuizReportCSV: async (quizId: string) => {
    const token = localStorage.getItem('token');
    const tenantId = localStorage.getItem('tenantId');
    
    const headers: any = {
      ...(token && { 'Authorization': `Bearer ${token}` }),
      ...(tenantId && { 'X-Tenant-Id': tenantId })
    };

    const response = await fetch(`${API_BASE_URL}/quizzes/${quizId}/report/export-csv`, {
      method: 'GET',
      headers
    });

    if (!response.ok) {
      throw new Error('Failed to export CSV');
    }

    return response.text();
  },

  // Get top performers for a quiz
  getTopPerformers: async (quizId: string, limit?: number) => {
    const params = new URLSearchParams();
    if (limit) params.append('limit', limit.toString());

    const queryString = params.toString();
    return authenticatedFetch(
      `${API_BASE_URL}/quizzes/${quizId}/report/top-performers${queryString ? `?${queryString}` : ''}`,
      { method: 'GET' }
    );
  },

  // Get quiz distribution stats (sent to, pending, completed, in-progress)
  getQuizDistributionStats: async (quizId: string) => {
    return authenticatedFetch(
      `${API_BASE_URL}/quizzes/${quizId}/report/distribution`,
      { method: 'GET' }
    );
  },

  // Get all quizzes for reporting (with stats)
  getQuizzesForReporting: async () => {
    return authenticatedFetch(`${API_BASE_URL}/quizzes/report/list`, {
      method: 'GET'
    });
  },
};

// Progress API
export const progressApi = {
  // Get progress for a course
  getProgress: async (courseId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/progress/course/${courseId}`, {
      method: 'GET'
    });
  },

  // Get completed chapter IDs for a course
  getCompletedChapters: async (courseId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/progress/course/${courseId}/completed-chapters`, {
      method: 'GET'
    });
  },

  // Mark chapter as completed
  markChapterComplete: async (chapterId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/progress/chapter/${chapterId}/complete`, {
      method: 'POST'
    });
  },

  // Check if chapter is completed
  isChapterCompleted: async (chapterId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/progress/chapter/${chapterId}/status`, {
      method: 'GET'
    });
  },
};

// Dashboard API
export const dashboardApi = {
  // Get admin dashboard stats
  getAdminStats: async () => {
    return authenticatedFetch(`${API_BASE_URL}/dashboard/admin-stats`, {
      method: 'GET'
    });
  },

  // Get student dashboard data
  getStudentDashboard: async () => {
    return authenticatedFetch(`${API_BASE_URL}/dashboard/student`, {
      method: 'GET'
    });
  },

  // Get rich admin overview (full dashboard)
  getAdminOverview: async () => {
    return authenticatedFetch(`${API_BASE_URL}/dashboard/admin-overview`, {
      method: 'GET'
    });
  },
};

// Interview Question API
export const interviewQuestionApi = {
  // ==================== ADMIN OPERATIONS ====================
  
  // Create single question
  createQuestion: async (questionData: {
    chapterId: string;
    subjectId: string;
    courseId: string;
    question: string;
    answer: string;
    explanation?: string;
    difficulty?: 'easy' | 'medium' | 'hard';
    category?: string;
    companyTags?: string[];
    tags?: string[];
  }) => {
    return authenticatedFetch(`${API_BASE_URL}/interview-questions`, {
      method: 'POST',
      body: JSON.stringify(questionData)
    });
  },

  // Bulk create questions
  bulkCreateQuestions: async (questions: any[]) => {
    return authenticatedFetch(`${API_BASE_URL}/interview-questions/bulk`, {
      method: 'POST',
      body: JSON.stringify({ questions })
    });
  },

  // Update question
  updateQuestion: async (questionId: string, updateData: any) => {
    return authenticatedFetch(`${API_BASE_URL}/interview-questions/${questionId}`, {
      method: 'PUT',
      body: JSON.stringify(updateData)
    });
  },

  // Delete question
  deleteQuestion: async (questionId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/interview-questions/${questionId}`, {
      method: 'DELETE'
    });
  },

  // Reorder questions
  reorderQuestions: async (chapterId: string, orders: { questionId: string; order: number }[]) => {
    return authenticatedFetch(`${API_BASE_URL}/interview-questions/chapter/${chapterId}/reorder`, {
      method: 'PUT',
      body: JSON.stringify({ orders })
    });
  },

  // ==================== QUERY OPERATIONS ====================

  // Get all questions with filters
  getAllQuestions: async (filters?: {
    difficulty?: string;
    category?: string;
    companyTag?: string;
    search?: string;
  }) => {
    const params = new URLSearchParams();
    if (filters?.difficulty) params.append('difficulty', filters.difficulty);
    if (filters?.category) params.append('category', filters.category);
    if (filters?.companyTag) params.append('companyTag', filters.companyTag);
    if (filters?.search) params.append('search', filters.search);
    
    const queryString = params.toString();
    return authenticatedFetch(
      `${API_BASE_URL}/interview-questions${queryString ? `?${queryString}` : ''}`,
      { method: 'GET' }
    );
  },

  // Get questions by chapter
  getQuestionsByChapter: async (chapterId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/interview-questions/chapter/${chapterId}`, {
      method: 'GET'
    });
  },

  // Get questions by subject
  getQuestionsBySubject: async (subjectId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/interview-questions/subject/${subjectId}`, {
      method: 'GET'
    });
  },

  // Get questions by course
  getQuestionsByCourse: async (courseId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/interview-questions/course/${courseId}`, {
      method: 'GET'
    });
  },

  // Get single question
  getQuestionById: async (questionId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/interview-questions/${questionId}`, {
      method: 'GET'
    });
  },

  // Mark question as helpful
  markHelpful: async (questionId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/interview-questions/${questionId}/helpful`, {
      method: 'POST'
    });
  },

  // Get chapter stats
  getChapterStats: async (chapterId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/interview-questions/chapter/${chapterId}/stats`, {
      method: 'GET'
    });
  },

  // ==================== STUDENT PROGRESS ====================

  // Get student progress for chapter
  getStudentProgress: async (chapterId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/interview-questions/progress/chapter/${chapterId}`, {
      method: 'GET'
    });
  },

  // Get student progress for course
  getStudentCourseProgress: async (courseId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/interview-questions/progress/course/${courseId}`, {
      method: 'GET'
    });
  },

  // Update student progress on a question
  updateStudentProgress: async (questionId: string, data: {
    status: 'not_reviewed' | 'reviewing' | 'understood' | 'confident';
    notes?: string;
    chapterId: string;
  }) => {
    return authenticatedFetch(`${API_BASE_URL}/interview-questions/progress/${questionId}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    });
  },
};

// Lead Stage API
export const leadDispositionApi = {
  getDispositions: async () =>
    authenticatedFetch(`${API_BASE_URL}/lead-dispositions`),
  getAllDispositions: async () =>
    authenticatedFetch(`${API_BASE_URL}/lead-dispositions/all`),
  createDisposition: async (data: { name: string; color: string; stageIds?: string[]; order?: number }) =>
    authenticatedFetch(`${API_BASE_URL}/lead-dispositions`, { method: 'POST', body: JSON.stringify(data) }),
  updateDisposition: async (id: string, data: Partial<{ name: string; color: string; stageIds: string[]; order: number; isActive: boolean }>) =>
    authenticatedFetch(`${API_BASE_URL}/lead-dispositions/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteDisposition: async (id: string) =>
    authenticatedFetch(`${API_BASE_URL}/lead-dispositions/${id}`, { method: 'DELETE' }),
};

export const leadStageApi = {
  getStages: async () => {
    return authenticatedFetch(`${API_BASE_URL}/lead-stages`);
  },
  createStage: async (data: { name: string; color: string }) => {
    return authenticatedFetch(`${API_BASE_URL}/lead-stages`, {
      method: 'POST',
      body: JSON.stringify(data)
    });
  },
  updateStage: async (stageId: string, data: { name?: string; color?: string }) => {
    return authenticatedFetch(`${API_BASE_URL}/lead-stages/${stageId}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    });
  },
  deleteStage: async (stageId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/lead-stages/${stageId}`, {
      method: 'DELETE'
    });
  },
  reorderStages: async (stageIds: string[]) => {
    return authenticatedFetch(`${API_BASE_URL}/lead-stages/reorder/all`, {
      method: 'PUT',
      body: JSON.stringify({ stageIds })
    });
  },
  initializeDefaults: async () => {
    return authenticatedFetch(`${API_BASE_URL}/lead-stages/initialize`, {
      method: 'POST'
    });
  }
};

// Pipeline settings: stages → sub-stages → reasons (server: routes/leadPipelineRoutes.ts)
const pipelineCall = (path: string, method = 'GET', body?: any) =>
  authenticatedFetch(`${API_BASE_URL}/lead-pipeline${path}`, { method, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });

export const leadPipelineApi = {
  get: () => pipelineCall(''),
  createStage: (data: any) => pipelineCall('/stages', 'POST', data),
  updateStage: (id: string, data: any) => pipelineCall(`/stages/${id}`, 'PUT', data),
  deleteStage: (id: string) => pipelineCall(`/stages/${id}`, 'DELETE'),
  reorderStages: (ids: string[]) => pipelineCall('/stages/reorder', 'PUT', { ids }),
  setLandingStage: (id: string) => pipelineCall(`/stages/${id}/landing`, 'PUT', {}),
  createSubStage: (data: any) => pipelineCall('/sub-stages', 'POST', data),
  updateSubStage: (id: string, data: any) => pipelineCall(`/sub-stages/${id}`, 'PUT', data),
  deleteSubStage: (id: string) => pipelineCall(`/sub-stages/${id}`, 'DELETE'),
  reorderSubStages: (stageId: string, ids: string[]) => pipelineCall(`/stages/${stageId}/sub-stages/reorder`, 'PUT', { ids }),
  createReason: (data: any) => pipelineCall('/reasons', 'POST', data),
  updateReason: (id: string, data: any) => pipelineCall(`/reasons/${id}`, 'PUT', data),
  deleteReason: (id: string) => pipelineCall(`/reasons/${id}`, 'DELETE'),
  reorderReasons: (subStageId: string, ids: string[]) => pipelineCall(`/sub-stages/${subStageId}/reasons/reorder`, 'PUT', { ids }),
  addStarter: () => pipelineCall('/starter', 'POST', {}),
  // Option lists: 'call_outcome' | 'followup_reason'
  getPicklist: (list: string, activeOnly = false) => pipelineCall(`/picklists/${list}${activeOnly ? '?active=1' : ''}`),
  createPicklistItem: (list: string, data: any) => pipelineCall(`/picklists/${list}`, 'POST', data),
  updatePicklistItem: (id: string, data: any) => pipelineCall(`/picklists/items/${id}`, 'PUT', data),
  deletePicklistItem: (id: string) => pipelineCall(`/picklists/items/${id}`, 'DELETE'),
  reorderPicklist: (list: string, ids: string[]) => pipelineCall(`/picklists/${list}/reorder`, 'PUT', { ids }),
};

// Lead API
export const leadApi = {
  /** People who can be assigned leads: Super Admin, System Admin and staff with a BDM role. */
  getCounsellors: async (opts: { withSystem?: boolean } = {}) => authenticatedFetch(`${API_BASE_URL}/leads/counsellors${opts.withSystem ? '?system=1' : ''}`),
  /** Counsellors with the calls still waiting for them (new to call, follow-ups today, overdue), fewest first. */
  getCounsellorsWithLoad: async () => authenticatedFetch(`${API_BASE_URL}/leads/counsellors?load=1`),
  /** Sales Team managers (the Lead Dashboard's "Team manager" filter). */
  getTeamManagers: async () => authenticatedFetch(`${API_BASE_URL}/leads/team-managers`),
  getLeads: async (filters?: { stageId?: string; source?: string; assignedTo?: string; search?: string; page?: number; limit?: number; dateFrom?: string; dateTo?: string; priority?: string; adId?: string; reEnquiry?: boolean; milestone?: string; subStageId?: string; followUp?: string; course?: string; campaign?: string; sort?: string; dir?: 'asc' | 'desc'; openOnly?: string; dateField?: string; reached?: string; teamManager?: string; gender?: string }) => {
    const params = new URLSearchParams();
    for (const k of ['milestone', 'subStageId', 'followUp', 'course', 'campaign', 'sort', 'dir', 'openOnly'] as const) {
      if (filters?.[k]) params.append(k, String(filters[k]));
    }
    // The Lead Dashboard's "Dates:", "Reached", Team manager and Gender filters. They were dropped here
    // before 2026-12-11, so the table ignored them; the server whitelists every value.
    for (const k of ['dateField', 'reached', 'teamManager', 'gender'] as const) {
      if (filters?.[k]) params.append(k, String(filters[k]));
    }
    if (filters?.adId) params.append('adId', filters.adId);
    if (filters?.reEnquiry) params.append('reEnquiry', 'true');
    if (filters?.stageId) params.append('stageId', filters.stageId);
    if (filters?.source) params.append('source', filters.source);
    if (filters?.assignedTo) params.append('assignedTo', filters.assignedTo);
    if (filters?.search) params.append('search', filters.search);
    if (filters?.page) params.append('page', String(filters.page));
    if (filters?.limit) params.append('limit', String(filters.limit));
    if (filters?.dateFrom) params.append('dateFrom', filters.dateFrom);
    if (filters?.dateTo) params.append('dateTo', filters.dateTo);
    if (filters?.priority) params.append('priority', filters.priority);
    const q = params.toString();
    return authenticatedFetch(`${API_BASE_URL}/leads${q ? `?${q}` : ''}`);
  },
  getLeadById: async (leadId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/leads/${leadId}`);
  },
  /** Lead Dashboard tiles and tab counts: each set holds the list's own params, counted with the list's filter. */
  getLeadCounts: async (sets: Record<string, Record<string, any>>) =>
    authenticatedFetch(`${API_BASE_URL}/leads/counts`, { method: 'POST', body: JSON.stringify({ sets }) }),
  /** Counts per milestone + follow-up/nurture counts, with the same filters as the list. */
  getMilestoneSummary: async (filters: Record<string, string | undefined>) => {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => { if (v) params.append(k, v); });
    return authenticatedFetch(`${API_BASE_URL}/leads/milestone-summary?${params.toString()}`);
  },
  /** Follow-up queue: tab = today | overdue | upcoming | unassigned | nurture */
  getQueue: async (tab: string, page = 1, opts: { limit?: number; stageId?: string; course?: string; assignedTo?: string; search?: string } = {}) => {
    const params = new URLSearchParams({ tab, page: String(page) });
    Object.entries(opts).forEach(([k, v]) => { if (v !== undefined && v !== '') params.set(k, String(v)); });
    return authenticatedFetch(`${API_BASE_URL}/leads/queue?${params.toString()}`);
  },
  getSavedViews: async () => authenticatedFetch(`${API_BASE_URL}/lead-views`),
  saveView: async (name: string, filters: Record<string, string>, shared = false) =>
    authenticatedFetch(`${API_BASE_URL}/lead-views`, { method: 'POST', body: JSON.stringify({ name, filters, shared }) }),
  deleteView: async (id: string) => authenticatedFetch(`${API_BASE_URL}/lead-views/${id}`, { method: 'DELETE' }),
  getSources: async () => {
    return authenticatedFetch(`${API_BASE_URL}/leads/sources`);
  },
  /** The ads leads came from, for the "which ad" filter. */
  getAds: async () => {
    return authenticatedFetch(`${API_BASE_URL}/leads/ads`);
  },
  createLead: async (data: any) => {
    return authenticatedFetch(`${API_BASE_URL}/leads`, {
      method: 'POST',
      body: JSON.stringify(data)
    });
  },
  updateLead: async (leadId: string, data: any) => {
    return authenticatedFetch(`${API_BASE_URL}/leads/${leadId}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    });
  },
  /** Live Leads Dashboard: today, right now (limited to the viewer's own leads). */
  getLive: async (tv = false) => authenticatedFetch(`${API_BASE_URL}/leads/live${tv ? '?tv=1' : ''}`),
  /** TV mode settings (call target off until switched on, idle minutes, popup, chime, slide seconds). */
  getLiveTvSettings: async () => authenticatedFetch(`${API_BASE_URL}/leads/live/tv-settings`),
  saveLiveTvSettings: async (body: Record<string, any>) => authenticatedFetch(`${API_BASE_URL}/leads/live/tv-settings`, { method: 'PUT', body: JSON.stringify(body) }),
  /** Website visits linked to this lead (visitor tracking): summary, top interest, hot badge, timeline. */
  websiteVisits: async (leadId: string) => authenticatedFetch(`${API_BASE_URL}/leads/${leadId}/website-visits`),
  /** A delete request: everything tracked on the website for this lead (admin). */
  deleteWebsiteVisits: async (leadId: string) => authenticatedFetch(`${API_BASE_URL}/leads/${leadId}/website-visits`, { method: 'DELETE' }),
  deleteLead: async (leadId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/leads/${leadId}`, {
      method: 'DELETE'
    });
  },
  /** Full stage change: stage → sub-stage → reason (+ details, note, next follow-up). 202 = waiting for approval. */
  changeStageFull: async (leadId: string, payload: { stageId: string; subStageId?: string; reasonId?: string; reasonDetail?: string; reason?: string; note?: string; nextFollowUp?: string; mentions?: string[]; overrideNoContact?: boolean; seatDetails?: { email: string; amountPaid: number; course: string } }) => {
    return authenticatedFetch(`${API_BASE_URL}/leads/${leadId}/stage`, { method: 'PATCH', body: JSON.stringify(payload) });
  },
  /** Send the seat reservation confirmation again (optionally to a corrected address). */
  resendSeatConfirmation: async (leadId: string, email?: string) =>
    authenticatedFetch(`${API_BASE_URL}/leads/${leadId}/seat-confirmation/resend`, { method: 'POST', body: JSON.stringify(email ? { email } : {}) }),
  bulkChangeStage: async (payload: { leadIds: string[]; stageId: string; subStageId?: string; reasonId?: string; reasonDetail?: string; reason?: string; note?: string; overrideNoContact?: boolean }) => {
    return authenticatedFetch(`${API_BASE_URL}/leads/bulk/stage`, { method: 'POST', body: JSON.stringify(payload) });
  },
  bulkAssign: async (leadIds: string[], assignedTo: string | null) => {
    return authenticatedFetch(`${API_BASE_URL}/leads/bulk/assign`, { method: 'POST', body: JSON.stringify({ leadIds, assignedTo }) });
  },
  /** Bulk reassign: counsellors to pick from (with open leads), who is ticked by default. */
  bulkReassignOptions: async () => authenticatedFetch(`${API_BASE_URL}/leads/bulk-reassign/options`),
  /** Who would get how many (nothing changes). Pass leadIds (ticked) or filters (the table's params). */
  bulkReassignPreview: async (payload: any) => authenticatedFetch(`${API_BASE_URL}/leads/bulk-reassign/preview`, { method: 'POST', body: JSON.stringify(payload) }),
  /** Start a bulk reassign; returns { runId }. Read the run for progress. */
  bulkReassign: async (payload: any) => authenticatedFetch(`${API_BASE_URL}/leads/bulk-reassign`, { method: 'POST', body: JSON.stringify(payload) }),
  bulkReassignRuns: async () => authenticatedFetch(`${API_BASE_URL}/leads/bulk-reassign/runs`),
  bulkReassignRun: async (runId: string) => authenticatedFetch(`${API_BASE_URL}/leads/bulk-reassign/runs/${runId}`),
  undoBulkReassign: async (runId: string) => authenticatedFetch(`${API_BASE_URL}/leads/bulk-reassign/runs/${runId}/undo`, { method: 'POST' }),
  changeStage: async (leadId: string, stageId: string, notInterestedReason?: string) => {
    return authenticatedFetch(`${API_BASE_URL}/leads/${leadId}/stage`, {
      method: 'PATCH',
      body: JSON.stringify({ stageId, notInterestedReason })
    });
  },
  /** The WhatsApp button was pressed: counts as one WhatsApp action in Team Activity (a repeat within two minutes is ignored). */
  logWhatsAppClick: async (leadId: string) => authenticatedFetch(`${API_BASE_URL}/leads/${leadId}/whatsapp-click`, { method: 'POST' }),
  /** "I am working in the app right now" (sent once a minute while active), with the lead page that is open, if any. */
  heartbeat: async (leadId?: string) => authenticatedFetch(`${API_BASE_URL}/leads/heartbeat`, { method: 'POST', body: JSON.stringify({ leadId }) }),
  getTeamOverview: async (params: { from?: string; to?: string }) => {
    const q = new URLSearchParams();
    if (params.from) q.append('from', params.from);
    if (params.to) q.append('to', params.to);
    return authenticatedFetch(`${API_BASE_URL}/leads/team-activity/overview${q.toString() ? `?${q}` : ''}`);
  },
  getTeamPerson: async (userId: string, date: string) => authenticatedFetch(`${API_BASE_URL}/leads/team-activity/person?userId=${encodeURIComponent(userId)}&date=${encodeURIComponent(date)}`),
  /** The Call button was pressed: counts as one call in Team Activity (a repeat within two minutes is ignored). */
  logCallClick: async (leadId: string, name?: string) => {
    // Ask "How did the call go?" when they come back (components/CallOutcomePrompt).
    markPendingCall(leadId, name);
    return authenticatedFetch(`${API_BASE_URL}/leads/${leadId}/call-click`, { method: 'POST' });
  },
  addActivity: async (leadId: string, data: { type: string; description: string; callOutcome?: string; disposition?: string; mentions?: string[] }, recordingFile?: File) => {
    if (recordingFile) {
      // Use FormData so the audio file can be sent as multipart
      const formData = new FormData();
      formData.append('type', data.type);
      formData.append('description', data.description);
      if (data.callOutcome) formData.append('callOutcome', data.callOutcome);
      if (data.mentions?.length) formData.append('mentions', JSON.stringify(data.mentions));
      formData.append('recording', recordingFile);

      const token = localStorage.getItem('token');
      const tenantId = localStorage.getItem('tenantId');
      const res = await fetch(`${API_BASE_URL}/leads/${leadId}/activities`, {
        method: 'POST',
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(tenantId ? { 'X-Tenant-Id': tenantId } : {})
          // Note: do NOT set Content-Type — browser sets it automatically with multipart boundary
        },
        body: formData
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ message: 'Upload failed' }));
        throw new Error(err.message || 'Failed to add activity');
      }
      return res.json();
    }
    return authenticatedFetch(`${API_BASE_URL}/leads/${leadId}/activities`, {
      method: 'POST',
      body: JSON.stringify(data)
    });
  },
  convertToStudent: async (leadId: string, password?: string) => {
    return authenticatedFetch(`${API_BASE_URL}/leads/${leadId}/convert`, {
      method: 'POST',
      body: JSON.stringify({ password })
    });
  },
  getAnalytics: async (filters?: Record<string, string | undefined>) => {
    const params = filters ? Object.entries(filters).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v!)}`) : [];
    const qs = params.length ? `?${params.join('&')}` : '';
    return authenticatedFetch(`${API_BASE_URL}/leads/analytics${qs}`);
  },
  getManagerBoard: async () => {
    return authenticatedFetch(`${API_BASE_URL}/leads/manager-board`);
  },
  exportLeads: (filters?: { stageId?: string; source?: string; assignedTo?: string; search?: string; dateFrom?: string; dateTo?: string; adId?: string; reEnquiry?: boolean }) => {
    const params = new URLSearchParams();
    if (filters?.adId) params.append('adId', filters.adId);
    if (filters?.reEnquiry) params.append('reEnquiry', 'true');
    if (filters?.stageId) params.append('stageId', filters.stageId);
    if (filters?.source) params.append('source', filters.source);
    if (filters?.assignedTo) params.append('assignedTo', filters.assignedTo);
    if (filters?.search) params.append('search', filters.search);
    if (filters?.dateFrom) params.append('dateFrom', filters.dateFrom);
    if (filters?.dateTo) params.append('dateTo', filters.dateTo);
    const q = params.toString();
    return `${API_BASE_URL}/leads/export${q ? `?${q}` : ''}`;
  },
  importLeads: async (csvData: string) => {
    return authenticatedFetch(`${API_BASE_URL}/leads/import`, {
      method: 'POST',
      body: JSON.stringify({ csvData })
    });
  },
  getAuditLogs: async (filters?: { leadId?: string; page?: number; limit?: number }) => {
    const params = new URLSearchParams();
    if (filters?.leadId) params.append('leadId', filters.leadId);
    if (filters?.page) params.append('page', String(filters.page));
    if (filters?.limit) params.append('limit', String(filters.limit));
    const q = params.toString();
    return authenticatedFetch(`${API_BASE_URL}/leads/audit-logs${q ? `?${q}` : ''}`);
  },
  getMyPerformance: async () => {
    return authenticatedFetch(`${API_BASE_URL}/leads/my-performance`);
  },
  getTeamActivity: async (params?: { date?: string; from?: string; to?: string }) => {
    const q = new URLSearchParams();
    if (params?.date) q.append('date', params.date);
    if (params?.from) q.append('from', params.from);
    if (params?.to) q.append('to', params.to);
    return authenticatedFetch(`${API_BASE_URL}/leads/team-activity${q.toString() ? `?${q}` : ''}`);
  },
  getTeamActivityDetails: async (params: { userId?: string | null; type?: string; date?: string; from?: string; to?: string }) => {
    const q = new URLSearchParams();
    if (params.userId) q.append('userId', String(params.userId));
    if (params.type) q.append('type', params.type);
    if (params.date) q.append('date', params.date);
    if (params.from) q.append('from', params.from);
    if (params.to) q.append('to', params.to);
    return authenticatedFetch(`${API_BASE_URL}/leads/team-activity/details${q.toString() ? `?${q}` : ''}`);
  },
  quickUpdate: async (leadId: string, data: { stageId?: string; nextFollowUp?: string; activityType?: string; activityDescription?: string; notes?: string }) => {
    return authenticatedFetch(`${API_BASE_URL}/leads/${leadId}/quick-update`, {
      method: 'PATCH',
      body: JSON.stringify(data)
    });
  },
  getAgingLeads: async (params?: { stageId?: string; days?: number }) => {
    const q = new URLSearchParams();
    if (params?.stageId) q.append('stageId', params.stageId);
    if (params?.days) q.append('days', String(params.days));
    return authenticatedFetch(`${API_BASE_URL}/leads/aging${q.toString() ? `?${q}` : ''}`);
  },
  getDuplicateLeads: async () => {
    return authenticatedFetch(`${API_BASE_URL}/leads/duplicates`);
  },
  mergeDuplicateLeads: async (primaryLeadId: string, duplicateLeadIds: string[]) => {
    return authenticatedFetch(`${API_BASE_URL}/leads/duplicates/merge`, {
      method: 'POST',
      body: JSON.stringify({ primaryLeadId, duplicateLeadIds })
    });
  },
  getPendingApprovals: async () => {
    // Reuse the leads list, filtering for leads that have pendingApproval set
    return authenticatedFetch(`${API_BASE_URL}/leads?hasPendingApproval=true`);
  },
  approveStageChange: async (leadId: string, approved: boolean, rejectReason?: string) => {
    return authenticatedFetch(`${API_BASE_URL}/leads/${leadId}/approve-stage`, {
      method: 'POST',
      body: JSON.stringify({ approved, rejectReason })
    });
  },
  getFunnelAnalytics: async (params?: { dateFrom?: string; dateTo?: string; assignedTo?: string }) => {
    const qs = params ? '?' + new URLSearchParams(Object.entries(params).filter(([, v]) => v) as any).toString() : '';
    return authenticatedFetch(`${API_BASE_URL}/leads/funnel-analytics${qs}`);
  },
  getStaleFollowups: async (days = 2, stageIds?: string[]) => {
    const qs = new URLSearchParams({ days: String(days) });
    if (stageIds && stageIds.length > 0) qs.set('stageIds', stageIds.join(','));
    return authenticatedFetch(`${API_BASE_URL}/leads/stale-followups?${qs.toString()}`);
  },
  getLeadActivities: async (leadId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/leads/${leadId}`).then((r: any) => r?.data?.activities || []);
  },
};

// Lead Form Config API
export const leadFormConfigApi = {
  getConfig: async () => {
    return authenticatedFetch(`${API_BASE_URL}/lead-form-config`);
  },
  updateConfig: async (data: { fields: any[]; sources?: string[] }) => {
    return authenticatedFetch(`${API_BASE_URL}/lead-form-config`, {
      method: 'PUT',
      body: JSON.stringify(data)
    });
  },
  addCustomField: async (data: { label: string; type: string; required?: boolean; options?: string[]; placeholder?: string }) => {
    return authenticatedFetch(`${API_BASE_URL}/lead-form-config/fields`, {
      method: 'POST',
      body: JSON.stringify(data)
    });
  },
  deleteCustomField: async (fieldKey: string) => {
    return authenticatedFetch(`${API_BASE_URL}/lead-form-config/fields/${fieldKey}`, {
      method: 'DELETE'
    });
  },
  // Stats cards configuration
  getStatsCardsConfig: async () => {
    return authenticatedFetch(`${API_BASE_URL}/lead-form-config/stats-cards`);
  },
  updateStatsCardsConfig: async (statsCards: any[]) => {
    return authenticatedFetch(`${API_BASE_URL}/lead-form-config/stats-cards`, {
      method: 'PUT',
      body: JSON.stringify({ statsCards })
    });
  },
  // Table columns configuration
  getTableColumnsConfig: async () => {
    return authenticatedFetch(`${API_BASE_URL}/lead-form-config/table-columns`);
  },
  updateTableColumnsConfig: async (tableColumns: any[]) => {
    return authenticatedFetch(`${API_BASE_URL}/lead-form-config/table-columns`, {
      method: 'PUT',
      body: JSON.stringify({ tableColumns })
    });
  }
};

// Lead Priority API
export const leadPriorityApi = {
  getConfig: async () => {
    return authenticatedFetch(`${API_BASE_URL}/lead-priority/config`);
  },
  updateConfig: async (data: any) => {
    return authenticatedFetch(`${API_BASE_URL}/lead-priority/config`, {
      method: 'PUT',
      body: JSON.stringify(data)
    });
  },
  addRule: async (data: any) => {
    return authenticatedFetch(`${API_BASE_URL}/lead-priority/rules`, {
      method: 'POST',
      body: JSON.stringify(data)
    });
  },
  updateRule: async (ruleId: string, data: any) => {
    return authenticatedFetch(`${API_BASE_URL}/lead-priority/rules/${ruleId}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    });
  },
  deleteRule: async (ruleId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/lead-priority/rules/${ruleId}`, {
      method: 'DELETE'
    });
  },
  updateThresholds: async (data: { hot: number; warm: number }) => {
    return authenticatedFetch(`${API_BASE_URL}/lead-priority/thresholds`, {
      method: 'PUT',
      body: JSON.stringify(data)
    });
  },
  calculateScore: async (leadId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/lead-priority/leads/${leadId}/score`);
  },
  getScoreBreakdown: async (leadId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/lead-priority/leads/${leadId}/breakdown`);
  },
  bulkRecalculate: async (leadIds?: string[]) => {
    return authenticatedFetch(`${API_BASE_URL}/lead-priority/recalculate`, {
      method: 'POST',
      body: JSON.stringify({ leadIds })
    });
  },
  resetToDefaults: async () => {
    return authenticatedFetch(`${API_BASE_URL}/lead-priority/reset`, {
      method: 'POST'
    });
  }
};

// Qualification API
export const qualificationApi = {
  getConfig: async () => {
    return authenticatedFetch(`${API_BASE_URL}/qualification/config`);
  },
  updateConfig: async (data: any) => {
    return authenticatedFetch(`${API_BASE_URL}/qualification/config`, {
      method: 'PUT',
      body: JSON.stringify(data)
    });
  },
  addQuestion: async (data: any) => {
    return authenticatedFetch(`${API_BASE_URL}/qualification/questions`, {
      method: 'POST',
      body: JSON.stringify(data)
    });
  },
  updateQuestion: async (questionId: string, data: any) => {
    return authenticatedFetch(`${API_BASE_URL}/qualification/questions/${questionId}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    });
  },
  deleteQuestion: async (questionId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/qualification/questions/${questionId}`, {
      method: 'DELETE'
    });
  },
  reorderQuestions: async (questionOrder: Array<{ id: string; order: number }>) => {
    return authenticatedFetch(`${API_BASE_URL}/qualification/questions/reorder`, {
      method: 'PUT',
      body: JSON.stringify({ questionOrder })
    });
  },
  getQuestionsForStage: async (stageId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/qualification/stage/${stageId}`);
  },
  saveLeadAnswers: async (leadId: string, data: { answers: any[]; progress: number }) => {
    return authenticatedFetch(`${API_BASE_URL}/qualification/leads/${leadId}/answers`, {
      method: 'POST',
      body: JSON.stringify(data)
    });
  },
  getLeadAnswers: async (leadId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/qualification/leads/${leadId}/answers`);
  },
  resetToDefaults: async () => {
    return authenticatedFetch(`${API_BASE_URL}/qualification/reset`, {
      method: 'POST'
    });
  }
};

// Sales Content API
export const salesContentApi = {
  getAll: async (filters?: { category?: string; tag?: string; search?: string; activeOnly?: boolean }) => {
    const params = new URLSearchParams();
    if (filters?.category) params.append('category', filters.category);
    if (filters?.tag) params.append('tag', filters.tag);
    if (filters?.search) params.append('search', filters.search);
    if (filters?.activeOnly) params.append('activeOnly', 'true');
    const q = params.toString();
    return authenticatedFetch(`${API_BASE_URL}/sales-content${q ? `?${q}` : ''}`);
  },
  getById: async (id: string) => {
    return authenticatedFetch(`${API_BASE_URL}/sales-content/${id}`);
  },
  create: async (data: any) => {
    return authenticatedFetch(`${API_BASE_URL}/sales-content`, {
      method: 'POST',
      body: JSON.stringify(data)
    });
  },
  update: async (id: string, data: any) => {
    return authenticatedFetch(`${API_BASE_URL}/sales-content/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    });
  },
  delete: async (id: string) => {
    return authenticatedFetch(`${API_BASE_URL}/sales-content/${id}`, {
      method: 'DELETE'
    });
  },
  shareWithLead: async (id: string, data: { leadId: string; channel: string; message?: string }) => {
    return authenticatedFetch(`${API_BASE_URL}/sales-content/${id}/share`, {
      method: 'POST',
      body: JSON.stringify(data)
    });
  },
  trackView: async (id: string, shareId?: string) => {
    return authenticatedFetch(`${API_BASE_URL}/sales-content/${id}/view`, {
      method: 'POST',
      body: JSON.stringify({ shareId })
    });
  },
  trackDownload: async (id: string) => {
    return authenticatedFetch(`${API_BASE_URL}/sales-content/${id}/download`, {
      method: 'POST'
    });
  },
  reorder: async (contentOrder: Array<{ id: string; order: number }>) => {
    return authenticatedFetch(`${API_BASE_URL}/sales-content/reorder`, {
      method: 'PUT',
      body: JSON.stringify({ contentOrder })
    });
  },
  getCategories: async () => {
    return authenticatedFetch(`${API_BASE_URL}/sales-content/categories`);
  },
  getByCategory: async () => {
    return authenticatedFetch(`${API_BASE_URL}/sales-content/by-category`);
  },
  getFeatured: async () => {
    return authenticatedFetch(`${API_BASE_URL}/sales-content/featured`);
  },
  getAnalytics: async () => {
    return authenticatedFetch(`${API_BASE_URL}/sales-content/analytics`);
  }
};

// Lead AI API
export const leadAIApi = {
  checkStatus: async () => {
    return authenticatedFetch(`${API_BASE_URL}/lead-ai/status`);
  },
  generateSummary: async (leadId: string, force?: boolean) => {
    return authenticatedFetch(`${API_BASE_URL}/lead-ai/leads/${leadId}/generate${force ? '?force=true' : ''}`, {
      method: 'POST'
    });
  },
  getSummary: async (leadId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/lead-ai/leads/${leadId}/summary`);
  },
  getQuickInsights: async (leadId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/lead-ai/leads/${leadId}/insights`);
  },
  getNextBestAction: async (leadId: string) => {
    return authenticatedFetch(`${API_BASE_URL}/lead-ai/leads/${leadId}/next-action`);
  },
  getLeadsNeedingSummary: async (limit?: number) => {
    return authenticatedFetch(`${API_BASE_URL}/lead-ai/pending${limit ? `?limit=${limit}` : ''}`);
  },
  bulkGenerateSummaries: async (leadIds: string[]) => {
    return authenticatedFetch(`${API_BASE_URL}/lead-ai/bulk-generate`, {
      method: 'POST',
      body: JSON.stringify({ leadIds })
    });
  }
};

// Lost Reason API
export const lostReasonApi = {
  getConfig: async () => {
    return authenticatedFetch(`${API_BASE_URL}/lost-reasons/config`);
  },
  updateConfig: async (data: any) => {
    return authenticatedFetch(`${API_BASE_URL}/lost-reasons/config`, {
      method: 'PUT',
      body: JSON.stringify(data)
    });
  },
  addReason: async (data: any) => {
    return authenticatedFetch(`${API_BASE_URL}/lost-reasons/reasons`, {
      method: 'POST',
      body: JSON.stringify(data)
    });
  },
  updateReason: async (reasonId: string, data: any) => {
    return authenticatedFetch(`${API_BASE_URL}/lost-reasons/reasons/${reasonId}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    });
  },
  deleteReason: async (reasonId: string, hardDelete?: boolean) => {
    return authenticatedFetch(`${API_BASE_URL}/lost-reasons/reasons/${reasonId}${hardDelete ? '?hardDelete=true' : ''}`, {
      method: 'DELETE'
    });
  },
  reorderReasons: async (reasonOrder: Array<{ id: string; order: number }>) => {
    return authenticatedFetch(`${API_BASE_URL}/lost-reasons/reasons/reorder`, {
      method: 'PUT',
      body: JSON.stringify({ reasonOrder })
    });
  },
  getCategories: async () => {
    return authenticatedFetch(`${API_BASE_URL}/lost-reasons/categories`);
  },
  getActiveReasons: async () => {
    return authenticatedFetch(`${API_BASE_URL}/lost-reasons/active`);
  },
  markLeadAsLost: async (leadId: string, data: { reasonId?: string; reason: string; detail?: string; reEngagementDate?: string }) => {
    return authenticatedFetch(`${API_BASE_URL}/lost-reasons/leads/${leadId}/mark-lost`, {
      method: 'POST',
      body: JSON.stringify(data)
    });
  },
  getAnalytics: async (dateRange?: { startDate?: string; endDate?: string }) => {
    const params = new URLSearchParams();
    if (dateRange?.startDate) params.append('startDate', dateRange.startDate);
    if (dateRange?.endDate) params.append('endDate', dateRange.endDate);
    const q = params.toString();
    return authenticatedFetch(`${API_BASE_URL}/lost-reasons/analytics${q ? `?${q}` : ''}`);
  },
  getReEngagementLeads: async (upcomingDays?: number) => {
    return authenticatedFetch(`${API_BASE_URL}/lost-reasons/reengagement${upcomingDays ? `?upcoming=${upcomingDays}` : ''}`);
  },
  reEngageLead: async (leadId: string, data: { newStage?: string; note?: string }) => {
    return authenticatedFetch(`${API_BASE_URL}/lost-reasons/leads/${leadId}/reengage`, {
      method: 'POST',
      body: JSON.stringify(data)
    });
  },
  resetToDefaults: async () => {
    return authenticatedFetch(`${API_BASE_URL}/lost-reasons/reset`, {
      method: 'POST'
    });
  }
};

// Google Sheet Integration API
export const googleSheetApi = {
  getIntegrations: async () =>
    authenticatedFetch(`${API_BASE_URL}/google-sheet-integrations`),

  getIntegration: async (id: string) =>
    authenticatedFetch(`${API_BASE_URL}/google-sheet-integrations/${id}`),

  fetchTabs: async (sheetUrl: string) =>
    authenticatedFetch(`${API_BASE_URL}/google-sheet-integrations/fetch-tabs`, {
      method: 'POST',
      body: JSON.stringify({ sheetUrl })
    }),

  fetchHeaders: async (sheetUrl: string, sheetName?: string) =>
    authenticatedFetch(`${API_BASE_URL}/google-sheet-integrations/fetch-headers`, {
      method: 'POST',
      body: JSON.stringify({ sheetUrl, sheetName })
    }),

  createIntegration: async (data: any) =>
    authenticatedFetch(`${API_BASE_URL}/google-sheet-integrations`, {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  updateIntegration: async (id: string, data: any) =>
    authenticatedFetch(`${API_BASE_URL}/google-sheet-integrations/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    }),

  deleteIntegration: async (id: string) =>
    authenticatedFetch(`${API_BASE_URL}/google-sheet-integrations/${id}`, {
      method: 'DELETE'
    }),

  triggerSync: async (id: string) =>
    authenticatedFetch(`${API_BASE_URL}/google-sheet-integrations/${id}/sync`, {
      method: 'POST'
    }),

  resetSync: async (id: string) =>
    authenticatedFetch(`${API_BASE_URL}/google-sheet-integrations/${id}/reset-sync`, {
      method: 'POST'
    })
};

// Lead Scoring API
export const leadSourceConfigApi = {
  getSources: async () =>
    authenticatedFetch(`${API_BASE_URL}/lead-source-config`),

  updateSource: async (sourceKey: string, data: any) =>
    authenticatedFetch(`${API_BASE_URL}/lead-source-config/${sourceKey}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    }),

  testConnection: async (sourceKey: string, config: Record<string, any> = {}) =>
    authenticatedFetch(`${API_BASE_URL}/lead-source-config/${sourceKey}/test`, {
      method: 'POST',
      body: JSON.stringify({ config })
    }),

  addThirdPartySource: async (data: { name: string; fieldMapping?: Record<string, string> }) =>
    authenticatedFetch(`${API_BASE_URL}/lead-source-config/third-party`, {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  removeThirdPartySource: async (name: string) =>
    authenticatedFetch(`${API_BASE_URL}/lead-source-config/third-party/${encodeURIComponent(name)}`, {
      method: 'DELETE'
    }),
};

export const leadScoringApi = {
  getConfig: async () =>
    authenticatedFetch(`${API_BASE_URL}/lead-scoring/config`),

  updateConfig: async (data: any) =>
    authenticatedFetch(`${API_BASE_URL}/lead-scoring/config`, {
      method: 'PUT',
      body: JSON.stringify(data)
    }),

  getTeamMembers: async () =>
    authenticatedFetch(`${API_BASE_URL}/lead-scoring/team-members`),

  /** apply: false = preview (counts what would change, writes nothing). */
  rescoreAll: async (apply = true) =>
    authenticatedFetch(`${API_BASE_URL}/lead-scoring/rescore-all`, {
      method: 'POST',
      body: JSON.stringify({ apply })
    }),
  /** What priority a lead with these details would get (rules = the page's unsaved settings). */
  tryRules: async (body: { passoutYear?: string; qualification?: string; course?: string; rules?: any }) =>
    authenticatedFetch(`${API_BASE_URL}/lead-scoring/try`, { method: 'POST', body: JSON.stringify(body) }),
};
// --- College Module API ------------------------------------------------------
export const departmentApi = {
  list: () =>
    authenticatedFetch(`${API_BASE_URL}/college/departments`),

  getById: (id: string) =>
    authenticatedFetch(`${API_BASE_URL}/college/departments/${id}`),

  create: (data: { name: string; code: string; description?: string; headUserId?: string }) =>
    authenticatedFetch(`${API_BASE_URL}/college/departments`, {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  update: (id: string, data: Partial<{ name: string; code: string; description: string; headUserId: string | null; isActive: boolean }>) =>
    authenticatedFetch(`${API_BASE_URL}/college/departments/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    }),

  remove: (id: string) =>
    authenticatedFetch(`${API_BASE_URL}/college/departments/${id}`, { method: 'DELETE' })
};

export const collegeMembershipApi = {
  list: (params?: { collegeRole?: string; departmentId?: string; yearOfStudy?: number }) => {
    const q = new URLSearchParams();
    if (params?.collegeRole)  q.set('collegeRole',  params.collegeRole);
    if (params?.departmentId) q.set('departmentId', params.departmentId);
    if (params?.yearOfStudy)  q.set('yearOfStudy',  String(params.yearOfStudy));
    return authenticatedFetch(`${API_BASE_URL}/college/membership?${q.toString()}`);
  },

  getMe: () =>
    authenticatedFetch(`${API_BASE_URL}/college/membership/me`),

  upsert: (data: {
    userId: string;
    collegeRole: string;
    departmentId?: string | null;
    yearOfStudy?: number | null;
    rollNumber?: string;
    academicYear?: string;
    division?: string;
    cgpa?: number;
    backlogs?: number;
    semesterGrades?: { semester: number; sgpa: number }[];
  }) =>
    authenticatedFetch(`${API_BASE_URL}/college/membership`, {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  updateAcademic: (userId: string, data: { cgpa?: number; backlogs?: number; semesterGrades?: { semester: number; sgpa: number }[] }) =>
    authenticatedFetch(`${API_BASE_URL}/college/membership/${userId}/academic`, {
      method: 'PATCH',
      body: JSON.stringify(data)
    }),

  deactivate: (userId: string) =>
    authenticatedFetch(`${API_BASE_URL}/college/membership/${userId}`, { method: 'DELETE' })
};

export const placementDriveApi = {
  list: (status?: string) => {
    const q = status ? `?status=${status}` : '';
    return authenticatedFetch(`${API_BASE_URL}/college/placement${q}`);
  },

  getById: (id: string) =>
    authenticatedFetch(`${API_BASE_URL}/college/placement/${id}`),

  create: (data: Record<string, any>) =>
    authenticatedFetch(`${API_BASE_URL}/college/placement`, {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  update: (id: string, data: Record<string, any>) =>
    authenticatedFetch(`${API_BASE_URL}/college/placement/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    }),

  remove: (id: string) =>
    authenticatedFetch(`${API_BASE_URL}/college/placement/${id}`, { method: 'DELETE' }),

  apply: (id: string) =>
    authenticatedFetch(`${API_BASE_URL}/college/placement/${id}/apply`, { method: 'POST' }),

  withdraw: (id: string) =>
    authenticatedFetch(`${API_BASE_URL}/college/placement/${id}/withdraw`, { method: 'POST' }),

  getStats: () =>
    authenticatedFetch(`${API_BASE_URL}/college/placement/stats`),

  getOverview: (batchId?: string) =>
    authenticatedFetch(`${API_BASE_URL}/college/placement/overview${batchId ? `?batchId=${batchId}` : ''}`),

  getApplicants: (id: string) =>
    authenticatedFetch(`${API_BASE_URL}/college/placement/${id}/applicants`),

  setApplicantStatus: (id: string, userId: string, status: string) =>
    authenticatedFetch(`${API_BASE_URL}/college/placement/${id}/applicants/${userId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status })
    }),

  addRound: (id: string, data: { name: string; date?: string; venue?: string; description?: string }) =>
    authenticatedFetch(`${API_BASE_URL}/college/placement/${id}/rounds`, {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  updateRound: (id: string, roundIndex: number, data: Record<string, any>) =>
    authenticatedFetch(`${API_BASE_URL}/college/placement/${id}/rounds/${roundIndex}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    }),

  removeRound: (id: string, roundIndex: number) =>
    authenticatedFetch(`${API_BASE_URL}/college/placement/${id}/rounds/${roundIndex}`, { method: 'DELETE' }),

  bulkStatusImport: (id: string, updates: { email?: string; rollNumber?: string; status: string }[]) =>
    authenticatedFetch(`${API_BASE_URL}/college/placement/${id}/applicants/bulk-status`, {
      method: 'POST',
      body: JSON.stringify({ updates })
    }),

  downloadCertificate: async (driveId: string, userId: string): Promise<string> => {
    const token = localStorage.getItem('token');
    const tenantId = localStorage.getItem('tenantId');
    const response = await fetch(`${API_BASE_URL}/college/placement/${driveId}/certificate/${userId}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        'X-Tenant-ID': tenantId || ''
      }
    });
    if (!response.ok) throw new Error('Failed to download certificate');
    const blob = await response.blob();
    return URL.createObjectURL(blob);
  },

  getAnalytics: () =>
    authenticatedFetch(`${API_BASE_URL}/college/placement/analytics`),

  getMyApplications: () =>
    authenticatedFetch(`${API_BASE_URL}/college/placement/my-applications`),
};

export const leaveApi = {
  apply: (body: { fromDate: string; toDate: string; reason: string }) =>
    authenticatedFetch(`${API_BASE_URL}/leave-requests`, { method: 'POST', body: JSON.stringify(body) }),
  my: () =>
    authenticatedFetch(`${API_BASE_URL}/leave-requests/my`),
  list: (status?: string) =>
    authenticatedFetch(`${API_BASE_URL}/leave-requests${status ? `?status=${status}` : ''}`),
  approve: (id: string, reviewNote?: string) =>
    authenticatedFetch(`${API_BASE_URL}/leave-requests/${id}/approve`, { method: 'POST', body: JSON.stringify({ reviewNote }) }),
  reject: (id: string, reviewNote?: string) =>
    authenticatedFetch(`${API_BASE_URL}/leave-requests/${id}/reject`, { method: 'POST', body: JSON.stringify({ reviewNote }) }),
};

export const notificationApi = {
  list: () =>
    authenticatedFetch(`${API_BASE_URL}/notifications`),

  unreadCount: () =>
    authenticatedFetch(`${API_BASE_URL}/notifications/unread-count`),

  markRead: (id: string) =>
    authenticatedFetch(`${API_BASE_URL}/notifications/${id}/read`, { method: 'PATCH' }),

  markAllRead: () =>
    authenticatedFetch(`${API_BASE_URL}/notifications/read-all`, { method: 'POST' })
};

export const departmentReportApi = {
  getReport: () =>
    authenticatedFetch(`${API_BASE_URL}/college/departments/report`)
};

export const collegeSnapshotApi = {
  getSnapshot: () =>
    authenticatedFetch(`${API_BASE_URL}/college/placement/snapshot`)
};

export const alumniApi = {
  list: (params?: { year?: number; department?: string; mentoring?: boolean }) => {
    const q = new URLSearchParams();
    if (params?.year) q.set('year', String(params.year));
    if (params?.department) q.set('department', params.department);
    if (params?.mentoring) q.set('mentoring', 'true');
    const qs = q.toString() ? `?${q}` : '';
    return authenticatedFetch(`${API_BASE_URL}/college/alumni${qs}`);
  },
  getOne: (id: string) =>
    authenticatedFetch(`${API_BASE_URL}/college/alumni/${id}`),
  create: (data: Record<string, any>) =>
    authenticatedFetch(`${API_BASE_URL}/college/alumni`, {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  update: (id: string, data: Record<string, any>) =>
    authenticatedFetch(`${API_BASE_URL}/college/alumni/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    }),
  remove: (id: string) =>
    authenticatedFetch(`${API_BASE_URL}/college/alumni/${id}`, { method: 'DELETE' }),
  getStats: () =>
    authenticatedFetch(`${API_BASE_URL}/college/alumni/stats`),

  // Mentoring requests
  requestMentoring: (alumniId: string, message: string) =>
    authenticatedFetch(`${API_BASE_URL}/college/alumni/mentoring-requests`, {
      method: 'POST',
      body: JSON.stringify({ alumniId, message })
    }),
  getMyMentoringRequests: () =>
    authenticatedFetch(`${API_BASE_URL}/college/alumni/mentoring-requests/mine`),
  respondToRequest: (requestId: string, status: 'accepted' | 'declined', responseMessage?: string) =>
    authenticatedFetch(`${API_BASE_URL}/college/alumni/mentoring-requests/${requestId}/respond`, {
      method: 'PATCH',
      body: JSON.stringify({ status, responseMessage })
    }),

  // Success stories + referrals
  getSuccessStories: () => authenticatedFetch(`${API_BASE_URL}/college/alumni/success-stories`),
  listReferrals: () => authenticatedFetch(`${API_BASE_URL}/college/alumni/referrals`),
  createReferral: (data: any) => authenticatedFetch(`${API_BASE_URL}/college/alumni/referrals`, { method: 'POST', body: JSON.stringify(data) }),
  updateReferral: (id: string, data: any) => authenticatedFetch(`${API_BASE_URL}/college/alumni/referrals/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteReferral: (id: string) => authenticatedFetch(`${API_BASE_URL}/college/alumni/referrals/${id}`, { method: 'DELETE' }),
  expressInterest: (id: string) => authenticatedFetch(`${API_BASE_URL}/college/alumni/referrals/${id}/interest`, { method: 'POST' }),
};

// --- Curriculum API ----------------------------------------------------------
export const curriculumApi = {
  list: (params?: { departmentId?: string; yearOfStudy?: number }) => {
    const q = new URLSearchParams();
    if (params?.departmentId) q.set('departmentId', params.departmentId);
    if (params?.yearOfStudy)  q.set('yearOfStudy',  String(params.yearOfStudy));
    const qs = q.toString() ? `?${q}` : '';
    return authenticatedFetch(`${API_BASE_URL}/college/curriculum${qs}`);
  },

  getById: (id: string) =>
    authenticatedFetch(`${API_BASE_URL}/college/curriculum/${id}`),

  create: (data: { departmentId: string; yearOfStudy: number; academicYear?: string; semesters: any[] }) =>
    authenticatedFetch(`${API_BASE_URL}/college/curriculum`, {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  update: (id: string, data: { semesters?: any[]; academicYear?: string; isActive?: boolean }) =>
    authenticatedFetch(`${API_BASE_URL}/college/curriculum/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    }),

  remove: (id: string) =>
    authenticatedFetch(`${API_BASE_URL}/college/curriculum/${id}`, { method: 'DELETE' })
};

// --- CRT API -----------------------------------------------------------------
export const crtApi = {
  list: (params?: { trainerId?: string; status?: string; departmentId?: string; year?: number }) => {
    const q = new URLSearchParams();
    if (params?.trainerId)    q.set('trainerId',    params.trainerId);
    if (params?.status)       q.set('status',       params.status);
    if (params?.departmentId) q.set('departmentId', params.departmentId);
    if (params?.year)         q.set('year',         String(params.year));
    const qs = q.toString() ? `?${q}` : '';
    return authenticatedFetch(`${API_BASE_URL}/college/crt${qs}`);
  },

  getById: (id: string) =>
    authenticatedFetch(`${API_BASE_URL}/college/crt/${id}`),

  create: (data: Record<string, any>) =>
    authenticatedFetch(`${API_BASE_URL}/college/crt`, {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  update: (id: string, data: Record<string, any>) =>
    authenticatedFetch(`${API_BASE_URL}/college/crt/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    }),

  remove: (id: string) =>
    authenticatedFetch(`${API_BASE_URL}/college/crt/${id}`, { method: 'DELETE' }),

  markAttendance: (id: string, attendance: { userId: string; status: 'present' | 'absent' | 'late' }[]) =>
    authenticatedFetch(`${API_BASE_URL}/college/crt/${id}/attendance`, {
      method: 'POST',
      body: JSON.stringify({ attendance })
    })
};

export const attendanceBulkApi = {
  bulkMark: (batchId: string, date: string, records: Array<{ studentId: string; status: 'present' | 'absent' | 'leave'; inTime?: string; outTime?: string; remarks?: string }>) =>
    authenticatedFetch(`${API_BASE_URL}/attendance/bulk`, {
      method: 'POST',
      body: JSON.stringify({ batchId, date, records })
    }),
  exportCSV: (batchId: string, startDate: string, endDate: string) => {
    const token = localStorage.getItem('token');
    const tenantId = localStorage.getItem('tenantId');
    const params = new URLSearchParams({ batchId, startDate, endDate });
    return fetch(`${API_BASE_URL}/attendance/export/csv?${params}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        'x-tenant-id': tenantId || ''
      }
    });
  }
};

// Follow-up Reminders API
export const followUpApi = {
  create: async (data: {
    leadId: string;
    type: string;
    title: string;
    scheduledAt: string;
    description?: string;
    priority?: string;
  }) => {
    return authenticatedFetch(`${API_BASE_URL}/follow-ups`, {
      method: 'POST',
      body: JSON.stringify(data)
    });
  },
  /** Get calendar events grouped by date.
   *  @param startDate ISO date string (e.g. "2025-01-01")
   *  @param endDate   ISO date string (e.g. "2025-01-31")
   */
  getCalendar: async (startDate: string, endDate: string, assignedTo?: string) => {
    const params = new URLSearchParams({ startDate, endDate });
    if (assignedTo) params.set('assignedTo', assignedTo);
    return authenticatedFetch(`${API_BASE_URL}/follow-ups/calendar?${params.toString()}`);
  },

  getMyFollowUps: async (page = 1, limit = 20) => {
    return authenticatedFetch(`${API_BASE_URL}/follow-ups/my?page=${page}&limit=${limit}`);
  },

  /** All follow-ups of one lead (newest first). */
  getLeadFollowUps: async (leadId: string) => authenticatedFetch(`${API_BASE_URL}/follow-ups/lead/${leadId}`),
  getTodayFollowUps: async () => {
    return authenticatedFetch(`${API_BASE_URL}/follow-ups/today`);
  },

  getOverdueFollowUps: async () => {
    return authenticatedFetch(`${API_BASE_URL}/follow-ups/overdue`);
  },

  completeFollowUp: async (id: string, data: { outcome?: string; notes?: string; nextAction?: string }) => {
    return authenticatedFetch(`${API_BASE_URL}/follow-ups/${id}/complete`, {
      method: 'PUT',
      body: JSON.stringify(data)
    });
  },

  rescheduleFollowUp: async (id: string, data: { scheduledAt: string; reason?: string }) => {
    return authenticatedFetch(`${API_BASE_URL}/follow-ups/${id}/reschedule`, {
      method: 'PUT',
      body: JSON.stringify(data)
    });
  },

  markAsMissed: async (id: string, reason?: string) => {
    return authenticatedFetch(`${API_BASE_URL}/follow-ups/${id}/missed`, {
      method: 'PUT',
      body: JSON.stringify({ reason })
    });
  },

  getTeamStats: async (params?: { date?: string; startDate?: string; endDate?: string }) => {
    const qs = params ? '?' + new URLSearchParams(Object.entries(params).filter(([, v]) => v) as any).toString() : '';
    return authenticatedFetch(`${API_BASE_URL}/follow-ups/team-stats${qs}`);
  },
};

// Meeting API
export const meetingApi = {
  create: async (data: {
    leadId: string;
    type: string;
    title: string;
    scheduledAt: string;
    durationMinutes?: number;
    attendees?: string[];
    meetingLink?: string;
    location?: string;
    notes?: string;
    sendWhatsApp?: boolean;
    sendEmail?: boolean;
  }) => {
    return authenticatedFetch(`${API_BASE_URL}/meetings`, {
      method: 'POST',
      body: JSON.stringify(data)
    });
  },

  list: async (params?: {
    leadId?: string;
    status?: string;
    type?: string;
    from?: string;
    to?: string;
    assignedTo?: string;
  }) => {
    const qs = params ? '?' + new URLSearchParams(Object.entries(params).filter(([, v]) => v) as any).toString() : '';
    return authenticatedFetch(`${API_BASE_URL}/meetings${qs}`);
  },

  getById: async (id: string) => {
    return authenticatedFetch(`${API_BASE_URL}/meetings/${id}`);
  },

  update: async (id: string, data: Partial<{
    title: string;
    scheduledAt: string;
    durationMinutes: number;
    attendees: string[];
    meetingLink: string;
    location: string;
    notes: string;
    sendWhatsApp: boolean;
    sendEmail: boolean;
    status: string;
    cancellationReason: string;
    feedback: string;
    nextAction: string;
  }>) => {
    return authenticatedFetch(`${API_BASE_URL}/meetings/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    });
  },

  delete: async (id: string) => {
    return authenticatedFetch(`${API_BASE_URL}/meetings/${id}`, { method: 'DELETE' });
  },

  getMyUpcoming: async () => {
    return authenticatedFetch(`${API_BASE_URL}/meetings/upcoming-mine`);
  },
};

// Lead Assignment — the one setting for how new leads get a counsellor (manual | round robin | rules)
export const leadAssignmentApi = {
  get: async () => authenticatedFetch(`${API_BASE_URL}/lead-assignment`),
  save: async (data: {
    mode: 'manual' | 'round_robin' | 'rules';
    members: { userId: string; available: boolean; maxPerDay: number | null; gender?: 'male' | 'female' | null }[];
    rules: { name: string; enabled: boolean; sources: string[]; courses: string[]; members: string[]; always?: boolean }[];
    genderPreference?: 'off' | 'opposite';
    receiverRoleIds?: string[];
  }) => authenticatedFetch(`${API_BASE_URL}/lead-assignment`, { method: 'PUT', body: JSON.stringify(data) }),
};

// Seat Reservation API (P5)
export const seatReservationApi = {
  getAll: async (params?: { status?: string; page?: number; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    if (params?.page)   q.set('page', String(params.page));
    if (params?.limit)  q.set('limit', String(params.limit));
    return authenticatedFetch(`${API_BASE_URL}/seat-reservations?${q.toString()}`);
  },
  getStats: async () =>
    authenticatedFetch(`${API_BASE_URL}/seat-reservations/stats`),
  getByLead: async (leadId: string) =>
    authenticatedFetch(`${API_BASE_URL}/seat-reservations/lead/${leadId}`),
  getById: async (id: string) =>
    authenticatedFetch(`${API_BASE_URL}/seat-reservations/${id}`),
  create: async (data: {
    studentName: string;
    studentEmail: string;
    studentPhone: string;
    courseName: string;
    batchName?: string;
    courseId?: string;
    batchId?: string;
    originalPrice: number;
    discountAmount?: number;
    discountReason?: string;
    seatNumber?: string;
    expiresAt?: string;
    notes?: string;
    demoEnabled?: boolean;
    demoPeriodDays?: number;
    installmentPlan?: Array<{ label: string; amount: number; dueDate?: string; status: string }>;
  }) => authenticatedFetch(`${API_BASE_URL}/seat-reservations`, {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  addPayment: async (reservationId: string, data: {
    amount: number;
    method: string;
    transactionId?: string;
    paidAt?: string;
    notes?: string;
    proofUrl?: string;
    installmentLabel?: string;
  }) => authenticatedFetch(`${API_BASE_URL}/seat-reservations/${reservationId}/payment`, {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  refundReservation: async (reservationId: string, data: {
    amount: number;
    reason?: string;
  }) => authenticatedFetch(`${API_BASE_URL}/seat-reservations/${reservationId}/refund`, {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  getMyReservations: async () =>
    authenticatedFetch(`${API_BASE_URL}/seat-reservations/me`),
  sendReceipt: async (reservationId: string) =>
    authenticatedFetch(`${API_BASE_URL}/seat-reservations/${reservationId}/send-receipt`, { method: 'POST', body: JSON.stringify({}) }),
  sendConfirmation: async (reservationId: string) =>
    authenticatedFetch(`${API_BASE_URL}/seat-reservations/${reservationId}/send-confirmation`, { method: 'POST', body: JSON.stringify({}) }),
  sendPaymentReminder: async (reservationId: string, data?: { dueDate?: string; customMessage?: string }) =>
    authenticatedFetch(`${API_BASE_URL}/seat-reservations/${reservationId}/send-payment-reminder`, {
      method: 'POST',
      body: JSON.stringify(data || {}),
    }),
  sendPreJoiningInfo: async (reservationId: string, data: {
    batchStartDate?: string;
    batchStartTime?: string;
    venue?: string;
    onlineLink?: string;
    documentsNeeded?: string[];
    customMessage?: string;
  }) => authenticatedFetch(`${API_BASE_URL}/seat-reservations/${reservationId}/send-prejoining`, {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  sendJoiningDay: async (reservationId: string, data?: {
    loginEmail?: string;
    tempPassword?: string;
    onlineLink?: string;
    customMessage?: string;
  }) => authenticatedFetch(`${API_BASE_URL}/seat-reservations/${reservationId}/send-joining-day`, {
    method: 'POST',
    body: JSON.stringify(data || {}),
  }),
  convertToStudent: async (reservationId: string, data?: { batchId?: string; password?: string }) =>
    authenticatedFetch(`${API_BASE_URL}/seat-reservations/${reservationId}/convert-to-student`, {
      method: 'POST',
      body: JSON.stringify(data || {}),
    }),
  cancel: async (reservationId: string, reason?: string) =>
    authenticatedFetch(`${API_BASE_URL}/seat-reservations/${reservationId}/cancel`, {
      method: 'PUT',
      body: JSON.stringify({ reason }),
    }),
  sendWhatsAppReminder: async (reservationId: string, data?: { customMessage?: string }) =>
    authenticatedFetch(`${API_BASE_URL}/seat-reservations/${reservationId}/send-whatsapp-reminder`, {
      method: 'POST',
      body: JSON.stringify(data || {}),
    }),
  updateDemoStatus: async (reservationId: string, demoStatus: 'active' | 'satisfied' | 'refunded') =>
    authenticatedFetch(`${API_BASE_URL}/seat-reservations/${reservationId}/demo-status`, {
      method: 'PATCH',
      body: JSON.stringify({ demoStatus }),
    }),
  setInstallmentPlan: async (reservationId: string, installmentPlan: Array<{ label: string; amount: number; dueDate?: string; status: string }>) =>
    authenticatedFetch(`${API_BASE_URL}/seat-reservations/${reservationId}/installment-plan`, {
      method: 'PUT',
      body: JSON.stringify({ installmentPlan }),
    }),
};

// Lead Fee API (P5)
export const leadFeeApi = {
  update: async (leadId: string, data: {
    feeQuote?: number;
    feeDiscount?: number;
    feeDiscountApproved?: boolean;
    paymentStatus?: string;
    paymentNotes?: string;
    depositAmount?: number;
    depositPaidAt?: string;
  }) => authenticatedFetch(`${API_BASE_URL}/leads/${leadId}/fee`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  }),
};

// ─── Public Quiz API ──────────────────────────────────────────────────────────

/** Admin-side: manage public quiz configurations */
export const publicQuizAdminApi = {
  getAllRegistrations: (params?: { page?: number; limit?: number; search?: string; week?: string }) => {
    const clean: Record<string, string> = {};
    if (params?.page != null) clean.page = String(params.page);
    if (params?.limit != null) clean.limit = String(params.limit);
    if (params?.search) clean.search = params.search;
    if (params?.week) clean.week = params.week;
    const qs = new URLSearchParams(clean).toString();
    return authenticatedFetch(`${API_BASE_URL}/public-quizzes/all-registrations${qs ? `?${qs}` : ''}`);
  },
  getRegistrationDetail: (subId: string) =>
    authenticatedFetch(`${API_BASE_URL}/public-quizzes/registrations/${subId}`),
  approveRegistration: (subId: string, weekLabel?: string) =>
    authenticatedFetch(`${API_BASE_URL}/public-quizzes/registrations/${subId}/approve`, { method: 'PUT', body: JSON.stringify({ weekLabel }) }),
  rejectRegistration: (subId: string, reason: string) =>
    authenticatedFetch(`${API_BASE_URL}/public-quizzes/registrations/${subId}/reject`, { method: 'PUT', body: JSON.stringify({ reason }) }),
  generateQuizLink: (subId: string, quizId: string, weekLabel?: string) =>
    authenticatedFetch(`${API_BASE_URL}/public-quizzes/registrations/${subId}/generate-link`, {
      method: 'PUT',
      body: JSON.stringify({ quizId, weekLabel }),
    }),
  getAvailableQuizzes: () =>
    authenticatedFetch(`${API_BASE_URL}/public-quizzes/available-quizzes`),
  getAllBatchConfigs: () =>
    authenticatedFetch(`${API_BASE_URL}/public-quizzes/all-batch-configs`),
  getWeekConfig: (weekLabel: string) => {
    const qs = new URLSearchParams({ weekLabel }).toString();
    return authenticatedFetch(`${API_BASE_URL}/public-quizzes/week-config?${qs}`);
  },
  setWeekConfig: (weekLabel: string, quizId: string, topperCount: number, extras?: { eventTitle?: string; eventDate?: string; eventEndDate?: string; eventTimeIST?: string; techBattleUrl?: string }) =>
    authenticatedFetch(`${API_BASE_URL}/public-quizzes/week-config`, {
      method: 'PUT',
      body: JSON.stringify({ weekLabel, quizId, topperCount, ...extras }),
    }),
  getLeaderboard: (weekLabel: string) => {
    const qs = new URLSearchParams({ weekLabel }).toString();
    return authenticatedFetch(`${API_BASE_URL}/public-quizzes/leaderboard?${qs}`);
  },
  sendWeekQuizLinks: (weekLabel: string) =>
    authenticatedFetch(`${API_BASE_URL}/public-quizzes/send-quiz-links`, {
      method: 'POST',
      body: JSON.stringify({ weekLabel }),
    }),
};

// ─── Public Quiz Session (no auth — token-based) ──────────────────────────────

export const publicQuizSessionApi = {
  getQuiz: (token: string, sessionId?: string) =>
    fetch(`${API_BASE_URL}/public/quiz/${token}`, {
      headers: sessionId ? { 'x-session-id': sessionId } : {},
    }).then(async (res) => {
      const data = await res.json();
      if (!res.ok) {
        pushClientError('GET', `/public/quiz/${token}`, res.status, data.message || 'Failed to load quiz');
        const err: any = new Error(data.message || 'Failed to load quiz');
        err.code = data.code;
        err.opensAt = data.opensAt;
        err.eventTimeIST = data.eventTimeIST;
        throw err;
      }
      return data;
    }),

  startQuiz: (token: string, sessionId: string) =>
    fetch(`${API_BASE_URL}/public/quiz/${token}/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId }),
    }).then(async (res) => {
      const data = await res.json();
      if (!res.ok) {
        pushClientError('POST', `/public/quiz/${token}/start`, res.status, data.message || 'Failed to start quiz');
        const err: any = new Error(data.message || 'Failed to start quiz');
        err.code = data.code;
        throw err;
      }
      return data;
    }),

  heartbeat: (token: string, sessionId: string) =>
    fetch(`${API_BASE_URL}/public/quiz/${token}/heartbeat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId }),
    }).catch(() => {}),

  submitQuiz: (token: string, answers: Record<string, string[]>) => {
    const answersArray = Object.entries(answers).map(([questionId, selectedOptions]) => ({
      questionId,
      selectedOptions,
    }));
    return fetch(`${API_BASE_URL}/public/quiz/${token}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answers: answersArray }),
    }).then(async (res) => {
      const data = await res.json();
      if (!res.ok) {
        pushClientError('POST', `/public/quiz/${token}/submit`, res.status, data.message || 'Failed to submit quiz');
        throw new Error(data.message || 'Failed to submit quiz');
      }
      return data;
    });
  },
};

// ─── Scheduled Interviews ─────────────────────────────────────────────────────
export const scheduledInterviewApi = {
  list: (params?: { status?: string; page?: number; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    if (params?.page) q.set('page', String(params.page));
    if (params?.limit) q.set('limit', String(params.limit));
    const qs = q.toString() ? `?${q}` : '';
    return authenticatedFetch(`${API_BASE_URL}/scheduled-interviews${qs}`);
  },
  getById: (id: string) =>
    authenticatedFetch(`${API_BASE_URL}/scheduled-interviews/${id}`),
  create: (data: Record<string, any>) =>
    authenticatedFetch(`${API_BASE_URL}/scheduled-interviews`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  update: (id: string, data: Record<string, any>) =>
    authenticatedFetch(`${API_BASE_URL}/scheduled-interviews/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  delete: (id: string) =>
    authenticatedFetch(`${API_BASE_URL}/scheduled-interviews/${id}`, { method: 'DELETE' }),
  addStudents: (id: string, studentIds: string[]) =>
    authenticatedFetch(`${API_BASE_URL}/scheduled-interviews/${id}/students`, {
      method: 'POST',
      body: JSON.stringify({ studentIds }),
    }),
  submitFeedback: (id: string, studentId: string, data: Record<string, any>) =>
    authenticatedFetch(`${API_BASE_URL}/scheduled-interviews/${id}/feedback/${studentId}`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getFeedback: (id: string, studentId: string) =>
    authenticatedFetch(`${API_BASE_URL}/scheduled-interviews/${id}/feedback/${studentId}`),
  releaseFeedback: (id: string, studentId: string, release: boolean) =>
    authenticatedFetch(`${API_BASE_URL}/scheduled-interviews/${id}/feedback/${studentId}/release`, {
      method: 'PATCH',
      body: JSON.stringify({ release }),
    }),
  releaseAll: (id: string) =>
    authenticatedFetch(`${API_BASE_URL}/scheduled-interviews/${id}/release-all`, { method: 'PATCH' }),
  resendEmail: (id: string) =>
    authenticatedFetch(`${API_BASE_URL}/scheduled-interviews/${id}/resend-email`, { method: 'POST' }),
  setStatus: (id: string, status: string) =>
    authenticatedFetch(`${API_BASE_URL}/scheduled-interviews/${id}`, { method: 'PUT', body: JSON.stringify({ status }) }),
  getStudentInterviews: (studentId: string) =>
    authenticatedFetch(`${API_BASE_URL}/scheduled-interviews/student/${studentId}`),
  // Student endpoints
  getMyInterviews: () =>
    authenticatedFetch(`${API_BASE_URL}/scheduled-interviews/my`),
  getMyFeedback: () =>
    authenticatedFetch(`${API_BASE_URL}/scheduled-interviews/my-feedback`),
  getMyFeedbackForInterview: (id: string) =>
    authenticatedFetch(`${API_BASE_URL}/scheduled-interviews/${id}/my-feedback`),
};

export const metaLeadsApi = {
  syncLeads: () =>
    authenticatedFetch(`${API_BASE_URL}/meta-leads/sync`, { method: 'POST' }),
  setupWebhook: () =>
    authenticatedFetch(`${API_BASE_URL}/meta-leads/setup-webhook`, { method: 'POST' }),
};

// ── Live Classes (100ms) ──────────────────────────────────────────────────────
export interface HmsClass {
  _id: string;
  title: string;
  description?: string;
  mode: 'online' | 'offline' | 'hybrid';
  instructorName: string;
  scheduledAt: string;
  durationMin: number;
  status: 'scheduled' | 'live' | 'ended' | 'cancelled';
  hlsUrl?: string;
  recordingReady?: boolean;
  recordingUrl?: string;
  batchId?: string;
  batchIds?: string[];
  openToInstitute?: boolean;
}

export interface HmsInvite {
  _id: string; kind: 'user' | 'contact' | 'batch'; name: string; email: string; phone: string; hasAccount: boolean;
  link: string; emailSentAt?: string | null; whatsappSentAt?: string | null; lastSendError: string;
  firstJoinedAt?: string | null; totalSeconds: number;
}
export interface HmsInviteSendResult { recipients: number; email: number; whatsapp: number; whatsappSkipped?: string }

/** A live-class guest's personal join link — no login, so no auth headers. */
export const liveGuestApi = {
  info: (token: string) => fetch(`${API_BASE_URL}/public/live/${encodeURIComponent(token)}`).then((r) => r.json()),
  join: (token: string, name: string) => fetch(`${API_BASE_URL}/public/live/${encodeURIComponent(token)}/join`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }),
  }).then((r) => r.json()),
};

export const hmsClassApi = {
  list: (status?: string) =>
    authenticatedFetch(`${API_BASE_URL}/hms-classes${status ? `?status=${status}` : ''}`),
  get: (id: string) => authenticatedFetch(`${API_BASE_URL}/hms-classes/${id}`),
  create: (body: any) =>
    authenticatedFetch(`${API_BASE_URL}/hms-classes`, { method: 'POST', body: JSON.stringify(body) }),
  update: (id: string, body: any) =>
    authenticatedFetch(`${API_BASE_URL}/hms-classes/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  remove: (id: string) =>
    authenticatedFetch(`${API_BASE_URL}/hms-classes/${id}`, { method: 'DELETE' }),
  start: (id: string) =>
    authenticatedFetch(`${API_BASE_URL}/hms-classes/${id}/start`, { method: 'POST' }),
  end: (id: string) =>
    authenticatedFetch(`${API_BASE_URL}/hms-classes/${id}/end`, { method: 'POST' }),
  joinToken: (id: string) =>
    authenticatedFetch(`${API_BASE_URL}/hms-classes/${id}/join-token`, { method: 'POST' }),
  setHlsUrl: (id: string, hlsUrl: string) =>
    authenticatedFetch(`${API_BASE_URL}/hms-classes/${id}/hls-url`, { method: 'POST', body: JSON.stringify({ hlsUrl }) }),
  changeRole: (id: string, peerId: string, toStage: boolean) =>
    authenticatedFetch(`${API_BASE_URL}/hms-classes/${id}/change-role`, { method: 'POST', body: JSON.stringify({ peerId, toStage }) }),
  importRecording: (id: string) =>
    authenticatedFetch(`${API_BASE_URL}/hms-classes/${id}/import-recording`, { method: 'POST' }),
  invites: (id: string) => authenticatedFetch(`${API_BASE_URL}/hms-classes/${id}/invites`),
  addInvites: (id: string, body: { userIds?: string[]; contacts?: string; batchIds?: string[]; openToInstitute?: boolean; send?: { email: boolean; whatsapp: boolean } }) =>
    authenticatedFetch(`${API_BASE_URL}/hms-classes/${id}/invites`, { method: 'POST', body: JSON.stringify(body) }),
  sendInvites: (id: string, body: { inviteIds?: string[]; email: boolean; whatsapp: boolean; onlyUnsent?: boolean }) =>
    authenticatedFetch(`${API_BASE_URL}/hms-classes/${id}/invites/send`, { method: 'POST', body: JSON.stringify(body) }),
  removeInvite: (id: string, inviteId: string) =>
    authenticatedFetch(`${API_BASE_URL}/hms-classes/${id}/invites/${inviteId}`, { method: 'DELETE' }),
  removeBatch: (id: string, batchId: string) =>
    authenticatedFetch(`${API_BASE_URL}/hms-classes/${id}/batches/${batchId}`, { method: 'DELETE' }),
  searchPeople: (q: string) =>
    authenticatedFetch(`${API_BASE_URL}/hms-classes/people/search?q=${encodeURIComponent(q)}`),
};

// Meta CRM conversion events + ad spend sync (server: routes/metaCrmRoutes.ts)
const metaCrmCall = (path: string, method = 'GET', body?: any) =>
  authenticatedFetch(`${API_BASE_URL}/meta-crm${path}`, { method, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });

export const metaCrmApi = {
  summary: () => metaCrmCall('/summary'),
  events: (params: { status?: string; page?: number; limit?: number } = {}) => {
    const q = new URLSearchParams();
    if (params.status) q.set('status', params.status);
    if (params.page) q.set('page', String(params.page));
    if (params.limit) q.set('limit', String(params.limit));
    return metaCrmCall(`/events${q.toString() ? `?${q}` : ''}`);
  },
  /** One lead's Meta events, oldest first (for the lead page). */
  leadEvents: (leadId: string) => metaCrmCall(`/lead/${leadId}`),
  retryFailed: () => metaCrmCall('/retry-failed', 'POST', {}),
  testSend: (leadId?: string) => metaCrmCall('/test-send', 'POST', leadId ? { leadId } : {}),
  getSettings: () => metaCrmCall('/settings'),
  updateSettings: (data: Record<string, any>) => metaCrmCall('/settings', 'PUT', data),
  syncSpend: (days = 3) => metaCrmCall(`/spend/sync?days=${days}`, 'POST', {}),
  backfillSpend: (days = 90) => metaCrmCall(`/spend/backfill?days=${days}`, 'POST', {}),
  spendStatus: () => metaCrmCall('/spend/status'),
  spendSummary: (from?: string, to?: string) => {
    const q = new URLSearchParams();
    if (from) q.set('from', from);
    if (to) q.set('to', to);
    return metaCrmCall(`/spend/summary${q.toString() ? `?${q}` : ''}`);
  },
};

// Admissions reports (server: routes/leadReportRoutes.ts)
export const leadReportApi = {
  /** Lead Dashboard: tiles, funnel, trend, follow-up tasks, tab counts. Omit dates for all time. */
  dashboard: (from?: string, to?: string, countBy?: 'created' | 'activity', rowFilters?: Record<string, any>) => {
    const q = new URLSearchParams(); if (from) q.append('from', from); if (to) q.append('to', to); if (countBy) q.append('countBy', countBy);
    // The filter row (stage, course, source, counsellor, search…): the charts follow it too.
    Object.entries(rowFilters || {}).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '' && v !== false) q.append(k, String(v)); });
    return authenticatedFetch(`${API_BASE_URL}/lead-reports/dashboard?${q.toString()}`);
  },
  admissions: (params: { from: string; to: string; assignedTo?: string; source?: string; course?: string }) => {
    const q = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v) q.append(k, v); });
    return authenticatedFetch(`${API_BASE_URL}/lead-reports/admissions?${q.toString()}`);
  },
  /** Leads Analysis (server: services/leadsAnalysisService.ts). Dates are YYYY-MM-DD (IST). */
  analysisCampaigns: (from: string, to: string) => authenticatedFetch(`${API_BASE_URL}/lead-reports/analysis/campaigns?${new URLSearchParams({ from, to })}`),
  analysisCampaign: (key: string, from: string, to: string, compare = true) =>
    authenticatedFetch(`${API_BASE_URL}/lead-reports/analysis/campaign?${new URLSearchParams({ key, from, to, compare: compare ? '1' : '0' })}`),
  /** The Excel workbook, as a Blob (needs the download permission). */
  analysisCampaignXlsx: async (key: string, from: string, to: string): Promise<Blob> => {
    const r = await fetch(`${API_BASE_URL}/lead-reports/analysis/campaign.xlsx?${new URLSearchParams({ key, from, to })}`, { headers: getAuthHeaders() as any });
    if (!r.ok) { const e = await r.json().catch(() => ({})); throw new Error(e.message || 'Could not build the Excel file'); }
    return r.blob();
  },
  /** Counsellor Report (server: services/counsellorReportService.ts). No from/to = all time. */
  counsellors: (params: Record<string, string | undefined>) => authenticatedFetch(`${API_BASE_URL}/lead-reports/counsellors?${reportQuery(params)}`),
  counsellorLeads: (params: Record<string, string | undefined>) => authenticatedFetch(`${API_BASE_URL}/lead-reports/counsellors/leads?${reportQuery(params)}`),
  counsellorsXlsx: async (params: Record<string, string | undefined>): Promise<Blob> => {
    const r = await fetch(`${API_BASE_URL}/lead-reports/counsellors.xlsx?${reportQuery(params)}`, { headers: getAuthHeaders() as any });
    if (!r.ok) { const e = await r.json().catch(() => ({})); throw new Error(e.message || 'Could not build the Excel file'); }
    return r.blob();
  },
};
/** Query string from the params that have a value. */
function reportQuery(params: Record<string, string | undefined>) {
  const q = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => { if (v) q.append(k, v); });
  return q.toString();
}

// CRM automation rules (server: routes/leadAutomationRoutes.ts)
export const leadAutomationApi = {
  get: () => authenticatedFetch(`${API_BASE_URL}/lead-automation`),
  save: (rules: Record<string, any>) => authenticatedFetch(`${API_BASE_URL}/lead-automation`, { method: 'PUT', body: JSON.stringify({ rules }) }),
  /** Follow-up ladder: automatic follow-ups for unanswered calls (server: services/leadFollowUpLadderService.ts). */
  ladder: () => authenticatedFetch(`${API_BASE_URL}/lead-automation/ladder`),
  saveLadder: (body: Record<string, any>) => authenticatedFetch(`${API_BASE_URL}/lead-automation/ladder`, { method: 'PUT', body: JSON.stringify(body) }),
  /** What picking this sub-stage would do for this lead now ("attempt 3 of 6, next call …"). */
  /** Lost leads that come back + "no Lost without a contact attempt" (server: services/leadComebackService.ts). */
  comeback: () => authenticatedFetch(`${API_BASE_URL}/lead-automation/comeback`),
  saveComeback: (body: Record<string, any>) => authenticatedFetch(`${API_BASE_URL}/lead-automation/comeback`, { method: 'PUT', body: JSON.stringify(body) }),
  /** Before a Lost move: is a call or message logged on this lead, and which closes need none. */
  lostCheck: (leadId: string) => authenticatedFetch(`${API_BASE_URL}/lead-automation/lost-check?leadId=${encodeURIComponent(leadId)}`),
  ladderPreview: (leadId: string, subStageId: string) => authenticatedFetch(`${API_BASE_URL}/lead-automation/ladder/preview?leadId=${encodeURIComponent(leadId)}&subStageId=${encodeURIComponent(subStageId)}`),
};

// ── Website Batches: the next batch date + seats shown on the public website ──
export interface WebsiteCourseRow { id: string; key: string; name: string; active: boolean; order: number }
export interface WebsiteBatchRow {
  id: string; courseKey: string; startDate: string; displayDate: string; daysLeft: number; seatsLeft: number; mode: string;
  showOnWebsite: boolean; state: 'live' | 'queued' | 'full' | 'hidden' | 'started'; updatedAt: string;
  history: { at: string; byName: string; change: string }[];
}
const wbJson = async (r: Response) => {
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.message || 'Something went wrong');
  return data;
};
export const websiteBatchApi = {
  overview: async () => (await wbJson(await fetch(`${API_BASE_URL}/website-batches`, { headers: getAuthHeaders() }))).data as {
    today: string;
    common: { key: string; name: string; live: string | null; batches: WebsiteBatchRow[] };
    courses: (WebsiteCourseRow & { live: string | null; batches: WebsiteBatchRow[] })[];
  },
  create: async (body: { courseKey: string; startDate: string; seatsLeft: number; mode?: string; showOnWebsite?: boolean }) =>
    wbJson(await fetch(`${API_BASE_URL}/website-batches`, { method: 'POST', headers: getAuthHeaders(), body: JSON.stringify(body) })),
  update: async (id: string, body: Partial<{ courseKey: string; startDate: string; seatsLeft: number; mode: string; showOnWebsite: boolean }>) =>
    wbJson(await fetch(`${API_BASE_URL}/website-batches/${id}`, { method: 'PUT', headers: getAuthHeaders(), body: JSON.stringify(body) })),
  remove: async (id: string) => wbJson(await fetch(`${API_BASE_URL}/website-batches/${id}`, { method: 'DELETE', headers: getAuthHeaders() })),
  saveCourse: async (body: { id?: string; key?: string; name?: string; active?: boolean }) =>
    (await wbJson(await fetch(`${API_BASE_URL}/website-batches/courses`, { method: 'POST', headers: getAuthHeaders(), body: JSON.stringify(body) }))).data as WebsiteCourseRow[],
};

/* Website Content (2026-11-27): placement numbers, companies and placed students for the public website. */
export interface WcHistory { at: string; byName: string; change: string }
export interface WcStat { id: string; value: string; label: string; published: boolean; history: WcHistory[]; updatedAt: string }
export type WcCompanyType = 'product' | 'service' | 'startup' | 'other';
export interface WcCompany {
  id: string; name: string; type: WcCompanyType; domain: string; logoId: string | null; logoUrl: string | null;
  showInStrip: boolean; published: boolean; students: number; history: WcHistory[]; updatedAt: string;
}
export interface WcStudent {
  id: string; name: string; photoId: string | null; photoUrl: string | null; courseKey: string; courseName: string; role: string;
  companyId: string | null; companyName: string; companyLogoUrl: string | null; packageLpa: number | null; packageText: string;
  batch: string; year: number | null; college: string; degree: string; quote: string; tags: string[]; placedOn: string;
  featured: boolean; consent: boolean; published: boolean; userId: string | null; history: WcHistory[]; updatedAt: string;
}
export interface WcOffer {
  candidateId: string; userId: string | null; name: string; companyName: string; role: string; packageLpa: number | null;
  college: string; degree: string; year: number | null; placedOn: string; status: string; hasCard: boolean;
}
export type WcList = 'stats' | 'companies' | 'students';
/** Website visitor tracking: dashboard, live now, most popular clicks (permission view_website_analytics). */
const waQuery = (q: Record<string, string | undefined>) => {
  const p = new URLSearchParams();
  Object.entries(q).forEach(([k, v]) => { if (v) p.set(k, v); });
  const s = p.toString();
  return s ? `?${s}` : '';
};
const waAuth = (): Record<string, string> => {
  const token = localStorage.getItem('token'); const tenantId = localStorage.getItem('tenantId');
  return { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(tenantId ? { 'X-Tenant-Id': tenantId } : {}) };
};
export const websiteAnalyticsApi = {
  dashboard: (q: { from?: string; to?: string; source?: string; device?: string; city?: string }) => authenticatedFetch(`${API_BASE_URL}/website-analytics/dashboard${waQuery(q)}`),
  live: () => authenticatedFetch(`${API_BASE_URL}/website-analytics/live`),
  clicks: (q: { from?: string; to?: string; path?: string }) => authenticatedFetch(`${API_BASE_URL}/website-analytics/clicks${waQuery(q)}`),
  filters: () => authenticatedFetch(`${API_BASE_URL}/website-analytics/filters`),
  performance: (q: { from?: string; to?: string; device?: string; connection?: string }) => authenticatedFetch(`${API_BASE_URL}/website-analytics/performance${waQuery(q)}`),
  heatmapPages: () => authenticatedFetch(`${API_BASE_URL}/website-analytics/heatmap/pages`),
  heatmap: (q: { path: string; device: string; from?: string; to?: string }) => authenticatedFetch(`${API_BASE_URL}/website-analytics/heatmap${waQuery(q)}`),
  deleteShot: (id: string) => authenticatedFetch(`${API_BASE_URL}/website-analytics/heatmap/shots/${id}`, { method: 'DELETE' }),
  /** Multipart upload: the browser sets the boundary, so no JSON Content-Type here. */
  uploadShot: async (path: string, device: string, file: File) => {
    const fd = new FormData();
    fd.append('path', path); fd.append('device', device); fd.append('image', file);
    const r = await fetch(`${API_BASE_URL}/website-analytics/heatmap/shots`, { method: 'POST', body: fd, headers: waAuth() });
    return r.json().catch(() => ({ success: false, message: `Upload failed (${r.status})` }));
  },
  /** The screenshot is private: fetched with the login, shown from a blob URL (revoke it when done). */
  shotUrl: async (id: string) => {
    const r = await fetch(`${API_BASE_URL}/website-analytics/heatmap/shots/${id}/image`, { headers: waAuth() });
    if (!r.ok) throw new Error('Could not load the screenshot');
    return URL.createObjectURL(await r.blob());
  },
};

export const websiteContentApi = {
  placements: async () => (await wbJson(await fetch(`${API_BASE_URL}/website-content/placements`, { headers: getAuthHeaders() }))).data as {
    apiUrl: string;
    courses: { key: string; name: string; active: boolean }[];
    tags: { key: string; label: string }[];
    companyTypes: WcCompanyType[];
    stats: WcStat[]; companies: WcCompany[]; students: WcStudent[];
  },
  create: async (list: WcList, body: any) =>
    (await wbJson(await fetch(`${API_BASE_URL}/website-content/${list}`, { method: 'POST', headers: getAuthHeaders(), body: JSON.stringify(body) }))).data as { id: string },
  update: async (list: WcList, id: string, body: any) =>
    wbJson(await fetch(`${API_BASE_URL}/website-content/${list}/${id}`, { method: 'PUT', headers: getAuthHeaders(), body: JSON.stringify(body) })),
  remove: async (list: WcList, id: string) =>
    wbJson(await fetch(`${API_BASE_URL}/website-content/${list}/${id}`, { method: 'DELETE', headers: getAuthHeaders() })),
  reorder: async (list: WcList, ids: string[]) =>
    wbJson(await fetch(`${API_BASE_URL}/website-content/${list}/reorder`, { method: 'POST', headers: getAuthHeaders(), body: JSON.stringify({ ids }) })),
  upload: async (kind: 'photo' | 'logo' | 'thumb', file: File) => {
    const fd = new FormData();
    fd.append('kind', kind);
    fd.append('file', file);
    const { 'Content-Type': _ct, ...headers } = getAuthHeaders() as Record<string, string>;
    return (await wbJson(await fetch(`${API_BASE_URL}/website-content/media`, { method: 'POST', headers, body: fd }))).data as { id: string; url: string };
  },
  lmsOffers: async (q = '') =>
    (await wbJson(await fetch(`${API_BASE_URL}/website-content/lms-offers?q=${encodeURIComponent(q)}`, { headers: getAuthHeaders() }))).data as WcOffer[],
  companyByName: async (name: string) =>
    (await wbJson(await fetch(`${API_BASE_URL}/website-content/companies/by-name`, { method: 'POST', headers: getAuthHeaders(), body: JSON.stringify({ name }) }))).data as { id: string; name: string },
};

/* Website Content stages 2–4 (2026-11-27): Tech Battle, events, courses, testimonials, trainers, site settings. */
export type WcStatSection = 'placements' | 'home' | 'tech_battle';
export interface WcPrize { place: string; amount: string; items: string[] }
export interface WcWinner { place: number; name: string; college: string; score: string; photoId: string | null; photoUrl: string | null }
export interface WcBattle {
  id: string; title: string; slug: string; status: string; visibility: string; startAt: string; endAt: string; date: string; time: string; ended: boolean;
  partnerCollege: string; partnerImageId: string | null; partnerImageUrl: string | null; winners: WcWinner[]; winnersPublished: boolean; history: WcHistory[];
}
export interface WcBattleSettings {
  scheduleText: string; eligibility: string; alsoOpenTo: string; durationText: string; modeText: string; topics: string[]; prizes: WcPrize[]; everyone: string[]; history: WcHistory[];
}
export interface WcEvent {
  id: string; type: 'hackathon' | 'workshop' | 'other'; title: string; summary: string; startDate: string; endDate: string; timeText: string; venue: string;
  mode: 'online' | 'offline' | 'hybrid'; teamSize: string; feeText: string; prizes: string[]; registerUrl: string; pageUrl: string;
  imageId: string | null; imageUrl: string | null; status: 'upcoming' | 'ongoing' | 'past'; published: boolean; history: WcHistory[];
}
export interface WcCourse {
  id: string; key: string; name: string; active: boolean; published: boolean; title: string; tagline: string; tags: string[]; duration: string; mode: string;
  seatsText: string; fee: string; oldFee: string; badge: string; pageUrl: string; brochureUrl: string; tools: string[];
  modules: { title: string; days: string; topics: string[] }[]; projects: { title: string; description: string; tags: string[] }[];
  timeline: { day: string; title: string; points: string[] }[]; faqs: { q: string; a: string }[];
  nextBatch: { startDate: string; displayDate: string; daysLeft: number; seatsLeft: number; mode: string } | null; history: WcHistory[];
  /** 2026-12-03: what a full course page on the website needs. */
  imageUrl: string; codingLevel: '' | 'none' | 'basic' | 'high'; seoTitle: string; seoDescription: string; highlights: string[]; careerRoles: string[];
  /** What is still needed before it can be published (a live course only shows these as a warning). */
  missing: string[];
}
export interface WcTestimonial {
  id: string; name: string; thumbId: string | null; thumbUrl: string | null; videoUrl: string; companyId: string | null; company: { name: string; logoUrl: string | null } | null;
  packageLpa: number | null; package: { lpa: number; text: string } | null; label: string; courseKey: string; course: { key: string; name: string } | null;
  quote: string; consent: boolean; published: boolean; history: WcHistory[];
}
export interface WcTrainer {
  id: string; name: string; photoId: string | null; photoUrl: string | null; title: string; company: string; experience: string; skills: string[];
  linkedin: string; bio: string; published: boolean; history: WcHistory[];
}
export type WcSectionList = 'events' | 'testimonials' | 'trainers';
export interface WcSections {
  battle: { settings: WcBattleSettings; stats: WcStat[]; currentId: string | null; battles: WcBattle[] };
  events: WcEvent[]; courses: WcCourse[]; testimonials: WcTestimonial[]; trainers: WcTrainer[];
  settings: { topBar: { enabled: boolean; text: string; linkText: string; url: string }; history: WcHistory[]; stats: WcStat[] };
  companies: { id: string; name: string }[];
  apiUrls: Record<'placements' | 'techBattle' | 'events' | 'courses' | 'testimonials' | 'trainers' | 'site' | 'nextBatch', string>;
}
const wcSend = async (method: string, path: string, body?: any) =>
  wbJson(await fetch(`${API_BASE_URL}/website-content${path}`, { method, headers: getAuthHeaders(), ...(body === undefined ? {} : { body: JSON.stringify(body) }) }));
export const websiteSectionsApi = {
  load: async () => (await wbJson(await fetch(`${API_BASE_URL}/website-content/sections`, { headers: getAuthHeaders() }))).data as WcSections,
  create: async (list: WcSectionList, body: any) => (await wcSend('POST', `/x/${list}`, body)).data as { id: string },
  update: (list: WcSectionList, id: string, body: any) => wcSend('PUT', `/x/${list}/${id}`, body),
  remove: (list: WcSectionList, id: string) => wcSend('DELETE', `/x/${list}/${id}`),
  reorder: (list: WcSectionList | 'courses', ids: string[]) => wcSend('POST', `/x/${list}/reorder`, { ids }),
  battleSettings: (body: Partial<WcBattleSettings>) => wcSend('PUT', '/tech-battle/settings', body),
  battleNote: (battleId: string, body: any) => wcSend('PUT', `/tech-battle/battles/${battleId}`, body),
  battleTop: async (battleId: string, n = 3) =>
    (await wbJson(await fetch(`${API_BASE_URL}/website-content/tech-battle/battles/${battleId}/leaderboard?n=${n}`, { headers: getAuthHeaders() }))).data as { place: number; name: string; college: string; score: string }[],
  addCourse: (body: { key: string; name: string }) => wcSend('POST', '/courses', body),
  saveCourse: (key: string, body: any) => wcSend('PUT', `/courses/${key}`, body),
  /** Upload a brochure PDF with progress (0–100). The course uses it only when its form is saved. */
  uploadBrochure: (key: string, file: File, onProgress: (pct: number) => void) =>
    new Promise<{ url: string; fileName: string; originalName: string; bytes: number }>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${API_BASE_URL}/website-content/courses/${encodeURIComponent(key)}/brochure`);
      const h = getAuthHeaders() as Record<string, string>;
      Object.entries(h).forEach(([k, v]) => { if (k.toLowerCase() !== 'content-type') xhr.setRequestHeader(k, v); });
      xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100)); };
      xhr.onload = () => {
        let body: any = {};
        try { body = JSON.parse(xhr.responseText || '{}'); } catch { /* not JSON */ }
        if (xhr.status >= 200 && xhr.status < 300) resolve(body.data);
        else reject(new Error(body.message || (xhr.status === 413 ? 'The brochure is larger than 30 MB.' : 'Could not upload the brochure.')));
      };
      xhr.onerror = () => reject(new Error('Could not upload the brochure. Check your connection and try again.'));
      const fd = new FormData();
      fd.append('file', file);
      xhr.send(fd);
    }),
  saveSettings: (body: any) => wcSend('PUT', '/settings', body),
};
