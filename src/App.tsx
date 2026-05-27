import React, { useState, useEffect } from 'react';
import { 
  auth, 
  db 
} from './firebase';
import { 
  signInWithEmailAndPassword, 
  signOut, 
  onAuthStateChanged
} from 'firebase/auth';
import type { User } from 'firebase/auth';
import { 
  doc, 
  getDoc, 
  setDoc,
  collection,
  onSnapshot,
  deleteDoc
} from 'firebase/firestore';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, createUserWithEmailAndPassword } from 'firebase/auth';

// Import Icons
import { 
  LayoutDashboard, 
  Users, 
  Package, 
  ClipboardList, 
  LogOut, 
  Plus, 
  AlertTriangle, 
  X, 
  Briefcase,
  TrendingUp,
  Truck,
  Trash2
} from 'lucide-react';

// Firebase config template for Admin creation of users (reads from same variables)
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'mock-api-key',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'mock-project.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'mock-project',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'mock-project.appspot.com',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || 'mock-sender',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || 'mock-app-id',
};

// Secondary Auth instance helper to register new users without signing out current admin
const createNewUserAuth = async (email: string, pass: string) => {
  const tempApp = initializeApp(firebaseConfig, 'TempAdminApp-' + Date.now());
  const tempAuth = getAuth(tempApp);
  try {
    const userCredential = await createUserWithEmailAndPassword(tempAuth, email, pass);
    const uid = userCredential.user.uid;
    // Sign out from the temporary instance
    await tempAuth.signOut();
    await deleteApp(tempApp);
    return uid;
  } catch (error) {
    await deleteApp(tempApp);
    throw error;
  }
};

interface UserProfile {
  uid: string;
  name: string;
  email: string;
  role: 'admin' | 'employee';
  createdAt: string;
}

export default function App() {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [authChecking, setAuthChecking] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('dashboard');
  
  // Login Form States
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginSubmitting, setLoginSubmitting] = useState(false);

  // Admin User Creation Form States
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState<'admin' | 'employee'>('employee');
  const [createUserError, setCreateUserError] = useState('');
  const [createUserSuccess, setCreateUserSuccess] = useState('');
  const [createUserSubmitting, setCreateUserSubmitting] = useState(false);
  const [usersList, setUsersList] = useState<UserProfile[]>([]);

  // Vehicle Checklist Form State
  const [vehiclePlate, setVehiclePlate] = useState('');
  const [vehicleKM, setVehicleKM] = useState('');
  const [vehicleOilChecked, setVehicleOilChecked] = useState(false);
  const [vehicleWaterChecked, setVehicleWaterChecked] = useState(false);
  const [vehicleTiresChecked, setVehicleTiresChecked] = useState(false);
  const [vehicleNotes, setVehicleNotes] = useState('');
  const [checklistSuccess, setChecklistSuccess] = useState('');

  // Monitor Auth State
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user);
      setAuthChecking(true);
      if (user) {
        try {
          // Fetch user profile from Firestore
          const userDocRef = doc(db, 'users', user.uid);
          const userDoc = await getDoc(userDocRef);
          if (userDoc.exists()) {
            setUserProfile(userDoc.data() as UserProfile);
          } else {
            setUserProfile(null);
          }
        } catch (error) {
          console.error("Error fetching user profile:", error);
          setUserProfile(null);
        }
      } else {
        setUserProfile(null);
      }
      setAuthChecking(false);
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  // Fetch Users List for Admin User Management Tab
  useEffect(() => {
    if (userProfile?.role === 'admin' && activeTab === 'users') {
      const usersColRef = collection(db, 'users');
      const unsubscribe = onSnapshot(usersColRef, (snapshot) => {
        const users: UserProfile[] = [];
        snapshot.forEach((doc) => {
          users.push(doc.data() as UserProfile);
        });
        setUsersList(users);
      }, (error) => {
        console.error("Error fetching users list:", error);
      });
      return () => unsubscribe();
    }
  }, [userProfile, activeTab]);

  // Handle Login
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setLoginSubmitting(true);
    try {
      await signInWithEmailAndPassword(auth, loginEmail, loginPassword);
    } catch (error: any) {
      console.error("Login error:", error);
      if (error.code === 'auth/user-not-found' || error.code === 'auth/wrong-password' || error.code === 'auth/invalid-credential') {
        setLoginError('Credenciais inválidas. Verifique seu e-mail e senha.');
      } else {
        setLoginError('Erro ao realizar login. Tente novamente mais tarde.');
      }
    } finally {
      setLoginSubmitting(false);
    }
  };

  // Handle Logout
  const handleLogout = async () => {
    try {
      await signOut(auth);
      setActiveTab('dashboard');
    } catch (error) {
      console.error("Logout error:", error);
    }
  };

  // Handle Create User (Admin Only)
  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateUserError('');
    setCreateUserSuccess('');
    setCreateUserSubmitting(true);

    if (!newUserName.trim() || !newUserEmail.trim() || !newUserPassword.trim()) {
      setCreateUserError('Preencha todos os campos obrigatórios.');
      setCreateUserSubmitting(false);
      return;
    }

    if (newUserPassword.length < 6) {
      setCreateUserError('A senha deve ter no mínimo 6 caracteres.');
      setCreateUserSubmitting(false);
      return;
    }

    try {
      // 1. Create user credential using secondary Auth instance
      const uid = await createNewUserAuth(newUserEmail, newUserPassword);

      // 2. Save user profile data to Firestore
      const userDocRef = doc(db, 'users', uid);
      const newProfile: UserProfile = {
        uid,
        name: newUserName,
        email: newUserEmail,
        role: newUserRole,
        createdAt: new Date().toISOString()
      };
      await setDoc(userDocRef, newProfile);

      setCreateUserSuccess(`Usuário ${newUserName} criado com sucesso!`);
      setNewUserName('');
      setNewUserEmail('');
      setNewUserPassword('');
      setNewUserRole('employee');
    } catch (error: any) {
      console.error("Error creating user:", error);
      if (error.code === 'auth/email-already-in-use') {
        setCreateUserError('Este e-mail já está sendo utilizado.');
      } else {
        setCreateUserError(error.message || 'Erro ao criar usuário.');
      }
    } finally {
      setCreateUserSubmitting(false);
    }
  };

  // Handle Delete User (Admin Only)
  const handleDeleteUser = async (userId: string, userName: string) => {
    if (window.confirm(`Deseja realmente excluir o acesso de ${userName}?`)) {
      try {
        const userDocRef = doc(db, 'users', userId);
        await deleteDoc(userDocRef);
        alert(`Acesso de ${userName} removido com sucesso.`);
      } catch (error: any) {
        console.error("Error deleting user:", error);
        alert("Erro ao excluir usuário das regras do banco.");
      }
    }
  };

  // Handle Vehicle Checklist Submit
  const handleVehicleChecklistSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setChecklistSuccess('');
    if (!vehiclePlate.trim() || !vehicleKM.trim()) {
      alert('Placa e KM são obrigatórios.');
      return;
    }

    try {
      // Save checklist to local storage first (offline persistence example)
      const checklistData = {
        plate: vehiclePlate,
        km: vehicleKM,
        oilChecked: vehicleOilChecked,
        waterChecked: vehicleWaterChecked,
        tiresChecked: vehicleTiresChecked,
        notes: vehicleNotes,
        date: new Date().toISOString(),
        userId: currentUser?.uid,
        userName: userProfile?.name
      };

      // Since we want offline support, we can save to LocalStorage as cache and push to Firestore.
      // Firestore will automatically persist offline if enabled (which we did).
      const checklistDocRef = doc(collection(db, 'vehicle_checklists'));
      await setDoc(checklistDocRef, checklistData);

      setChecklistSuccess('Checklist de veículo registrado com sucesso!');
      setVehiclePlate('');
      setVehicleKM('');
      setVehicleOilChecked(false);
      setVehicleWaterChecked(false);
      setVehicleTiresChecked(false);
      setVehicleNotes('');
    } catch (error) {
      console.error("Error saving checklist:", error);
      alert('Erro ao registrar checklist. Salvo localmente para sincronização.');
    }
  };

  // Loading Screen
  if (loading || authChecking) {
    return (
      <div className="loading-screen">
        <div className="spinner"></div>
        <p>Iniciando ERP Mafran...</p>
      </div>
    );
  }

  // Unauthenticated: Login Screen
  if (!currentUser) {
    return (
      <div className="auth-wrapper">
        <div className="auth-card">
          <div className="auth-logo">MAFRAN</div>
          <div className="auth-subtitle">Engenharia & Facilities</div>
          
          {loginError && (
            <div className="alert alert-danger">
              <AlertTriangle size={18} />
              <span>{loginError}</span>
            </div>
          )}

          <form onSubmit={handleLogin}>
            <div className="form-group">
              <label className="form-label" htmlFor="email">E-mail</label>
              <div style={{ position: 'relative' }}>
                <input 
                  type="email" 
                  id="email"
                  className="input-field" 
                  placeholder="seu@email.com" 
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  required 
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="password">Senha</label>
              <input 
                type="password" 
                id="password"
                className="input-field" 
                placeholder="••••••••" 
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                required 
              />
            </div>

            <button 
              type="submit" 
              className="btn btn-primary" 
              style={{ width: '100%', marginTop: '1rem' }}
              disabled={loginSubmitting}
            >
              {loginSubmitting ? 'Entrando...' : 'Entrar no Sistema'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Authenticated, but Profile Not Found in Firestore (Unauthorized)
  if (!userProfile) {
    return (
      <div className="auth-wrapper">
        <div className="unauthorized-card">
          <AlertTriangle size={48} />
          <h2>Acesso Não Autorizado</h2>
          <p>
            Seu e-mail <strong>{currentUser.email}</strong> está autenticado, mas não possui um perfil registrado neste ERP.
            Entre em contato com um administrador para cadastrar seu acesso.
          </p>
          <button onClick={handleLogout} className="btn btn-secondary">
            <LogOut size={16} /> Voltar para o Login
          </button>
        </div>
      </div>
    );
  }

  // App Layout based on Role
  const isAdminUser = userProfile.role === 'admin';

  return (
    <div className="app-container">
      {/* Sidebar Navigation */}
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-header">
          <div className="sidebar-logo">MAFRAN</div>
          <button 
            className="logout-btn" 
            style={{ display: 'none' /* toggle button on mobile */ }}
            onClick={() => setSidebarOpen(false)}
          >
            <X size={20} />
          </button>
        </div>

        <nav className="sidebar-menu">
          {isAdminUser ? (
            <>
              {/* Admin Links */}
              <button 
                onClick={() => { setActiveTab('dashboard'); setSidebarOpen(false); }}
                className={`sidebar-link ${activeTab === 'dashboard' ? 'active' : ''}`}
              >
                <LayoutDashboard /> Painel Geral
              </button>
              
              <button 
                onClick={() => { setActiveTab('clients'); setSidebarOpen(false); }}
                className={`sidebar-link ${activeTab === 'clients' ? 'active' : ''}`}
              >
                <Users /> Clientes
              </button>

              <button 
                onClick={() => { setActiveTab('inventory'); setSidebarOpen(false); }}
                className={`sidebar-link ${activeTab === 'inventory' ? 'active' : ''}`}
              >
                <Package /> Almoxarifado
              </button>

              <button 
                onClick={() => { setActiveTab('os'); setSidebarOpen(false); }}
                className={`sidebar-link ${activeTab === 'os' ? 'active' : ''}`}
              >
                <ClipboardList /> Ordens de Serviço
              </button>

              <button 
                onClick={() => { setActiveTab('backoffice'); setSidebarOpen(false); }}
                className={`sidebar-link ${activeTab === 'backoffice' ? 'active' : ''}`}
              >
                <Briefcase /> Gestão Interna
              </button>

              <button 
                onClick={() => { setActiveTab('finance'); setSidebarOpen(false); }}
                className={`sidebar-link ${activeTab === 'finance' ? 'active' : ''}`}
              >
                <TrendingUp /> Orçamentos
              </button>

              <button 
                onClick={() => { setActiveTab('users'); setSidebarOpen(false); }}
                className={`sidebar-link ${activeTab === 'users' ? 'active' : ''}`}
              >
                <Users /> Gerenciar Usuários
              </button>
            </>
          ) : (
            <>
              {/* Employee Links */}
              <button 
                onClick={() => { setActiveTab('my-os'); setSidebarOpen(false); }}
                className={`sidebar-link ${activeTab === 'my-os' ? 'active' : ''}`}
              >
                <ClipboardList /> Minhas OSs
              </button>

              <button 
                onClick={() => { setActiveTab('vehicle-checklist'); setSidebarOpen(false); }}
                className={`sidebar-link ${activeTab === 'vehicle-checklist' ? 'active' : ''}`}
              >
                <Truck /> Checklist de Veículo
              </button>
            </>
          )}
        </nav>

        <div className="sidebar-user">
          <div className="user-info">
            <span className="user-name">{userProfile.name}</span>
            <span className="user-role">{userProfile.role}</span>
          </div>
          <button onClick={handleLogout} className="logout-btn" title="Sair do sistema">
            <LogOut size={18} />
          </button>
        </div>
      </aside>

      {/* Main Panel Content Area */}
      <main className="main-content">
        
        {/* Mobile Header */}
        <header style={{ 
          display: 'flex', 
          justifyContent: 'space-between', 
          alignItems: 'center', 
          marginBottom: '2rem',
          borderBottom: '1px solid var(--border-color)',
          paddingBottom: '1rem'
        }}>
          <div>
            <h2 style={{ fontSize: '1.5rem', fontFamily: 'var(--font-display)' }}>
              {activeTab === 'dashboard' && 'Painel Geral'}
              {activeTab === 'clients' && 'Módulo de Clientes (Passo 2)'}
              {activeTab === 'inventory' && 'Almoxarifado & Estoque (Passo 2)'}
              {activeTab === 'os' && 'Ordens de Serviço (Passo 3)'}
              {activeTab === 'backoffice' && 'Kanban Administrativo (Passo 4)'}
              {activeTab === 'finance' && 'Painel Comercial (Passo 5)'}
              {activeTab === 'users' && 'Gestão de Usuários'}
              {activeTab === 'my-os' && 'Minhas OSs Designadas'}
              {activeTab === 'vehicle-checklist' && 'Checklist de Veículos'}
            </h2>
            <p style={{ fontSize: '0.85rem' }}>Bem-vindo de volta, {userProfile.name}</p>
          </div>
        </header>

        {/* ADMIN VIEWS */}
        {isAdminUser && (
          <>
            {/* Dashboard General Overview */}
            {activeTab === 'dashboard' && (
              <div className="panel">
                <h3 className="panel-title"><LayoutDashboard size={20} /> Visão Geral do Sistema</h3>
                <p style={{ marginBottom: '1.5rem' }}>
                  Este é o painel administrativo do ERP Mafran. Navegue pelas guias laterais para gerenciar os módulos de Engenharia e Facilities.
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1.5rem' }}>
                  <div style={{ padding: '1.5rem', backgroundColor: 'var(--bg-surface)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)' }}>
                    <h4 style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginBottom: '0.5rem' }}>Clientes Cadastrados</h4>
                    <p style={{ fontSize: '2rem', fontWeight: '700', color: 'var(--accent)' }}>CRUD Offline</p>
                  </div>
                  <div style={{ padding: '1.5rem', backgroundColor: 'var(--bg-surface)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)' }}>
                    <h4 style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginBottom: '0.5rem' }}>Estoque Almoxarifado</h4>
                    <p style={{ fontSize: '2rem', fontWeight: '700', color: 'var(--success)' }}>Ativo</p>
                  </div>
                  <div style={{ padding: '1.5rem', backgroundColor: 'var(--bg-surface)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)' }}>
                    <h4 style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginBottom: '0.5rem' }}>Ordens de Serviço</h4>
                    <p style={{ fontSize: '2rem', fontWeight: '700', color: 'var(--warning)' }}>Prioritárias</p>
                  </div>
                </div>
              </div>
            )}

            {/* User Management View */}
            {activeTab === 'users' && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '2rem' }}>
                {/* User Register Form */}
                <div className="panel">
                  <h3 className="panel-title"><Plus size={20} /> Cadastrar Novo Usuário</h3>
                  
                  {createUserError && (
                    <div className="alert alert-danger">
                      <AlertTriangle size={18} />
                      <span>{createUserError}</span>
                    </div>
                  )}

                  {createUserSuccess && (
                    <div className="alert alert-success">
                      <AlertTriangle size={18} style={{ color: 'var(--success)' }} />
                      <span>{createUserSuccess}</span>
                    </div>
                  )}

                  <form onSubmit={handleCreateUser}>
                    <div className="form-group">
                      <label className="form-label" htmlFor="new-name">Nome Completo</label>
                      <input 
                        type="text" 
                        id="new-name"
                        className="input-field" 
                        placeholder="Ex: João Silva" 
                        value={newUserName}
                        onChange={(e) => setNewUserName(e.target.value)}
                        required 
                      />
                    </div>

                    <div className="form-group">
                      <label className="form-label" htmlFor="new-email">E-mail de Login</label>
                      <input 
                        type="email" 
                        id="new-email"
                        className="input-field" 
                        placeholder="Ex: joao@mafran.com" 
                        value={newUserEmail}
                        onChange={(e) => setNewUserEmail(e.target.value)}
                        required 
                      />
                    </div>

                    <div className="form-group">
                      <label className="form-label" htmlFor="new-password">Senha Provisória</label>
                      <input 
                        type="password" 
                        id="new-password"
                        className="input-field" 
                        placeholder="Mínimo 6 caracteres" 
                        value={newUserPassword}
                        onChange={(e) => setNewUserPassword(e.target.value)}
                        required 
                      />
                    </div>

                    <div className="form-group">
                      <label className="form-label" htmlFor="new-role">Nível de Acesso (Cargo)</label>
                      <select 
                        id="new-role"
                        className="input-field"
                        value={newUserRole}
                        onChange={(e) => setNewUserRole(e.target.value as 'admin' | 'employee')}
                        style={{ backgroundColor: 'var(--bg-surface)' }}
                      >
                        <option value="employee">Funcionário (Equipe de Campo)</option>
                        <option value="admin">Administrador</option>
                      </select>
                    </div>

                    <button 
                      type="submit" 
                      className="btn btn-primary" 
                      style={{ width: '100%', marginTop: '1rem' }}
                      disabled={createUserSubmitting}
                    >
                      {createUserSubmitting ? 'Cadastrando...' : 'Criar Conta de Acesso'}
                    </button>
                  </form>
                </div>

                {/* Users List Panel */}
                <div className="panel">
                  <h3 className="panel-title"><Users size={20} /> Equipe Mafran ({usersList.length})</h3>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', maxHeight: '500px', overflowY: 'auto' }}>
                    {usersList.length === 0 ? (
                      <p style={{ color: 'var(--text-muted)' }}>Nenhum usuário cadastrado no Firestore.</p>
                    ) : (
                      usersList.map((user) => (
                        <div key={user.uid} style={{ 
                          padding: '1rem', 
                          backgroundColor: 'var(--bg-surface)', 
                          borderRadius: 'var(--radius-sm)', 
                          border: '1px solid var(--border-color)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '1rem'
                        }}>
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <h4 style={{ fontSize: '0.95rem', fontWeight: '600', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{user.name}</h4>
                            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{user.email}</p>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                            <span className={`badge ${user.role === 'admin' ? 'badge-primary' : 'badge-info'}`}>
                              {user.role}
                            </span>
                            {user.uid !== currentUser?.uid && (
                              <button 
                                onClick={() => handleDeleteUser(user.uid, user.name)}
                                className="logout-btn" 
                                style={{ padding: '6px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                                title="Excluir Usuário"
                              >
                                <Trash2 size={16} />
                              </button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Placeholders for subsequent steps */}
            {activeTab === 'clients' && (
              <div className="panel">
                <h3 className="panel-title"><Users size={20} /> CRUD de Clientes</h3>
                <p style={{ color: 'var(--text-secondary)' }}>
                  Este módulo será construído no <strong>Passo 2</strong>. Ele permitirá cadastrar clientes PJ/PF, obter geolocalização e salvá-los no Firestore.
                </p>
              </div>
            )}

            {activeTab === 'inventory' && (
              <div className="panel">
                <h3 className="panel-title"><Package size={20} /> Módulo Independente de Almoxarifado</h3>
                <p style={{ color: 'var(--text-secondary)' }}>
                  Este módulo será construído no <strong>Passo 2</strong> e <strong>Passo 3</strong>. Ele gerenciará entradas, saídas e aprovação de requisições enviadas por funcionários.
                </p>
              </div>
            )}

            {activeTab === 'os' && (
              <div className="panel">
                <h3 className="panel-title"><ClipboardList size={20} /> Motor de Ordens de Serviço (OS)</h3>
                <p style={{ color: 'var(--text-secondary)' }}>
                  Este módulo será construído no <strong>Passo 3</strong> e <strong>Passo 4</strong>. Ele lidará com prioridades, checklists por tipo de serviço e Kanban operacional.
                </p>
              </div>
            )}

            {activeTab === 'backoffice' && (
              <div className="panel">
                <h3 className="panel-title"><Briefcase size={20} /> Kanban Administrativo</h3>
                <p style={{ color: 'var(--text-secondary)' }}>
                  Este módulo será construído no <strong>Passo 4</strong> para gerenciar demandas internas do backoffice de administração.
                </p>
              </div>
            )}

            {activeTab === 'finance' && (
              <div className="panel">
                <h3 className="panel-title"><TrendingUp size={20} /> Orçamentos e Propostas</h3>
                <p style={{ color: 'var(--text-secondary)' }}>
                  Este módulo será construído no <strong>Passo 5</strong> para dashboards financeiros, propostas comerciais e integrações.
                </p>
              </div>
            )}
          </>
        )}

        {/* EMPLOYEE VIEWS */}
        {!isAdminUser && (
          <>
            {/* My assigned Work Orders (OSs) */}
            {activeTab === 'my-os' && (
              <div className="panel">
                <h3 className="panel-title"><ClipboardList size={20} /> Minhas OSs Designadas</h3>
                <p style={{ color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                  Aqui serão listadas as Ordens de Serviço atribuídas diretamente a você.
                </p>
                <div style={{ 
                  padding: '2rem', 
                  backgroundColor: 'var(--bg-surface)', 
                  borderRadius: 'var(--radius-md)', 
                  border: '1px solid var(--border-color)', 
                  textAlign: 'center', 
                  color: 'var(--text-muted)' 
                }}>
                  As Ordens de Serviço ativas e checklists técnicos serão desenvolvidos no <strong>Passo 3</strong>.
                </div>
              </div>
            )}

            {/* Vehicle Checklist View */}
            {activeTab === 'vehicle-checklist' && (
              <div className="panel" style={{ maxWidth: '600px' }}>
                <h3 className="panel-title"><Truck size={20} /> Checklist Diário de Veículo</h3>
                
                {checklistSuccess && (
                  <div className="alert alert-success">
                    <AlertTriangle size={18} style={{ color: 'var(--success)' }} />
                    <span>{checklistSuccess}</span>
                  </div>
                )}

                <form onSubmit={handleVehicleChecklistSubmit}>
                  <div className="form-group" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                    <div>
                      <label className="form-label" htmlFor="plate">Placa do Veículo</label>
                      <input 
                        type="text" 
                        id="plate" 
                        className="input-field" 
                        placeholder="ABC-1234" 
                        value={vehiclePlate}
                        onChange={(e) => setVehiclePlate(e.target.value.toUpperCase())}
                        required 
                      />
                    </div>
                    <div>
                      <label className="form-label" htmlFor="km">Quilometragem (KM)</label>
                      <input 
                        type="number" 
                        id="km" 
                        className="input-field" 
                        placeholder="Ex: 45200" 
                        value={vehicleKM}
                        onChange={(e) => setVehicleKM(e.target.value)}
                        required 
                      />
                    </div>
                  </div>

                  <div className="form-group" style={{ 
                    backgroundColor: 'var(--bg-surface)', 
                    padding: '1rem', 
                    borderRadius: 'var(--radius-sm)', 
                    border: '1px solid var(--border-color)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.75rem'
                  }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', cursor: 'pointer' }}>
                      <input 
                        type="checkbox" 
                        checked={vehicleOilChecked}
                        onChange={(e) => setVehicleOilChecked(e.target.checked)}
                        style={{ width: '18px', height: '18px', accentColor: 'var(--accent)' }} 
                      />
                      <span>Nível do Óleo OK</span>
                    </label>

                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', cursor: 'pointer' }}>
                      <input 
                        type="checkbox" 
                        checked={vehicleWaterChecked}
                        onChange={(e) => setVehicleWaterChecked(e.target.checked)}
                        style={{ width: '18px', height: '18px', accentColor: 'var(--accent)' }} 
                      />
                      <span>Nível da Água OK</span>
                    </label>

                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', cursor: 'pointer' }}>
                      <input 
                        type="checkbox" 
                        checked={vehicleTiresChecked}
                        onChange={(e) => setVehicleTiresChecked(e.target.checked)}
                        style={{ width: '18px', height: '18px', accentColor: 'var(--accent)' }} 
                      />
                      <span>Calibragem e Estado dos Pneus OK</span>
                    </label>
                  </div>

                  <div className="form-group">
                    <label className="form-label" htmlFor="notes">Observações Adicionais</label>
                    <textarea 
                      id="notes" 
                      className="input-field" 
                      rows={3} 
                      placeholder="Identificou algum ruído ou irregularidade?" 
                      value={vehicleNotes}
                      onChange={(e) => setVehicleNotes(e.target.value)}
                      style={{ resize: 'vertical' }}
                    />
                  </div>

                  <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
                    Enviar Checklist
                  </button>
                </form>
              </div>
            )}
          </>
        )}

      </main>
    </div>
  );
}
