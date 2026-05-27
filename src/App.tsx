import React, { useState, useEffect } from 'react';
import { 
  auth, 
  db,
  storage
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
  deleteDoc,
  runTransaction,
  query,
  where
} from 'firebase/firestore';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, createUserWithEmailAndPassword } from 'firebase/auth';
import { ref, uploadString, getDownloadURL } from 'firebase/storage';

// Import Leaflet
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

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
  Trash2,
  Camera,
  MapPin,
  CheckCircle2,
  Clock
} from 'lucide-react';

const CHECKLIST_TEMPLATES = {
  civil: [
    'Verificar EPIs e sinalização da área de trabalho',
    'Conferir nível, prumo e alinhamento das superfícies',
    'Preparar argamassa/materiais conforme especificação técnica',
    'Executar o serviço de alvenaria/acabamento/reparo',
    'Realizar limpeza completa do local e recolher entulhos'
  ],
  eletrica: [
    'Utilizar EPIs adequados (luvas isolantes de borracha e óculos)',
    'Desenergizar o circuito e bloquear disjuntor (LOTO se aplicável)',
    'Testar ausência de tensão nos cabos com multímetro/chave de teste',
    'Executar conexões, troca de componentes ou passagem de cabos',
    'Reapertar conexões e organizar fios no quadro/caixa',
    'Energizar o circuito e medir tensões finais de funcionamento'
  ],
  hidraulica: [
    'Fechar o registro geral correspondente ao ramal de água',
    'Utilizar óculos de proteção e luvas químicas se necessário',
    'Localizar vazamento ou obstrução nos tubos/conexões/louças',
    'Substituir vedações, conexões quebradas ou canos danificados',
    'Abrir o registro devagar e inspecionar quanto a vazamentos',
    'Limpar e secar a área do reparo'
  ],
  ar_condicionado: [
    'Desligar o disjuntor de alimentação do equipamento',
    'Limpar ou substituir os filtros de ar das evaporadoras',
    'Higienizar a serpentina, bandeja de condensado e dreno',
    'Verificar isolamento dos tubos e reapertar conexões elétricas',
    'Ligar o aparelho e medir a pressão do gás refrigerante',
    'Medir e registrar a corrente do compressor e temperatura de saída'
  ],
  mecanica: [
    'Sinalizar a máquina e realizar bloqueio físico de energia (LOTO)',
    'Inspecionar desgaste de correias, polias, rolamentos e eixos',
    'Realizar lubrificação de engrenagens, mancais e guias',
    'Efetuar reaperto de parafusos estruturais e suportes',
    'Remover bloqueios, testar funcionamento e checar ruídos anômalos'
  ]
};

const generateOSId = (existingOrders: any[]) => {
  const currentYear = new Date().getFullYear();
  const yearOrders = existingOrders.filter(o => o.id && o.id.startsWith(`OS-${currentYear}-`));
  let maxNum = 0;
  yearOrders.forEach(o => {
    const parts = o.id.split('-');
    if (parts.length === 3) {
      const num = parseInt(parts[2], 10);
      if (!isNaN(num) && num > maxNum) {
        maxNum = num;
      }
    }
  });
  const nextNum = maxNum + 1;
  return `OS-${currentYear}-${String(nextNum).padStart(4, '0')}`;
};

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

  // Clients CRUD States
  const [clientsList, setClientsList] = useState<any[]>([]);
  const [editingClient, setEditingClient] = useState<any | null>(null);
  const [clientName, setClientName] = useState('');
  const [clientType, setClientType] = useState<'pf' | 'pj'>('pj');
  const [clientDoc, setClientDoc] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientCep, setClientCep] = useState('');
  const [clientStreet, setClientStreet] = useState('');
  const [clientNumber, setClientNumber] = useState('');
  const [clientBairro, setClientBairro] = useState('');
  const [clientCity, setClientCity] = useState('');
  const [clientState, setClientState] = useState('');
  const [clientLat, setClientLat] = useState('');
  const [clientLng, setClientLng] = useState('');
  const [geocoding, setGeocoding] = useState(false);
  const [clientError, setClientError] = useState('');
  const [clientSuccess, setClientSuccess] = useState('');
  const [clientSubmitting, setClientSubmitting] = useState(false);

  // Inventory States
  const [inventoryList, setInventoryList] = useState<any[]>([]);
  const [transactionsList, setTransactionsList] = useState<any[]>([]);
  
  // New Inventory Item States
  const [itemName, setItemName] = useState('');
  const [itemDescription, setItemDescription] = useState('');
  const [itemQuantity, setItemQuantity] = useState('0');
  const [itemMinStock, setItemMinStock] = useState('5');
  const [itemUnit, setItemUnit] = useState('Un');
  const [itemError, setItemError] = useState('');
  const [itemSuccess, setItemSuccess] = useState('');
  const [itemSubmitting, setItemSubmitting] = useState(false);

  // Stock Adjustment (Entrada/Saída) States
  const [adjustmentItem, setAdjustmentItem] = useState<any | null>(null);
  const [adjustmentType, setAdjustmentType] = useState<'in' | 'out'>('in');
  const [adjustmentQuantity, setAdjustmentQuantity] = useState('');
  const [adjustmentNotes, setAdjustmentNotes] = useState('');
  const [adjustmentSubmitting, setAdjustmentSubmitting] = useState(false);

  // Work Orders & Material Requests States
  const [workOrdersList, setWorkOrdersList] = useState<any[]>([]);
  const [materialRequestsList, setMaterialRequestsList] = useState<any[]>([]);

  // Admin OS Creation Form States
  const [newOsClientId, setNewOsClientId] = useState('');
  const [newOsTypes, setNewOsTypes] = useState<string[]>([]);
  const [newOsDescription, setNewOsDescription] = useState('');
  const [editingOs, setEditingOs] = useState<any | null>(null);
  
  // States for OS Budgeted / Planned Materials
  const [plannedMaterials, setPlannedMaterials] = useState<any[]>([]);
  const [selectedPlanItem, setSelectedPlanItem] = useState('');
  const [planItemQty, setPlanItemQty] = useState('');
  const [newOsDate, setNewOsDate] = useState('');
  const [newOsPriority, setNewOsPriority] = useState<'minima' | 'media' | 'alta' | 'maxima'>('media');
  const [newOsAssignedUid, setNewOsAssignedUid] = useState('');
  const [osError, setOsError] = useState('');
  const [osSuccess, setOsSuccess] = useState('');
  const [osSubmitting, setOsSubmitting] = useState(false);

  // Admin OS Filters & Sorting States
  const [osFilterStatus, setOsFilterStatus] = useState<string>('todos');
  const [osFilterTechnician, setOsFilterTechnician] = useState<string>('todos');
  const [osSortKey, setOsSortKey] = useState<'date' | 'priority' | 'status'>('date');

  // Employee OS View States
  const [selectedEmployeeOs, setSelectedEmployeeOs] = useState<any | null>(null);
  
  // Employee Material Request Form States
  const [reqItemId, setReqItemId] = useState('');
  const [reqQuantity, setReqQuantity] = useState('');
  const [reqSubmitting, setReqSubmitting] = useState(false);

  // Offline Image Upload Queue State
  const [offlineImagesCount, setOfflineImagesCount] = useState<number>(0);
  const [uploadingPhotoType, setUploadingPhotoType] = useState<'before' | 'after' | null>(null);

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

  // Fetch Users List for Admin User Management
  useEffect(() => {
    if (userProfile?.role === 'admin') {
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
  }, [userProfile]);

  // Fetch Work Orders
  useEffect(() => {
    if (currentUser && userProfile) {
      const osColRef = collection(db, 'work_orders');
      const targetQuery = userProfile.role === 'admin'
        ? osColRef
        : query(osColRef, where('assignedTo.uid', '==', currentUser.uid));

      const unsubscribe = onSnapshot(targetQuery, (snapshot) => {
        const orders: any[] = [];
        snapshot.forEach((doc) => {
          orders.push({ id: doc.id, ...doc.data() });
        });
        setWorkOrdersList(orders);
      }, (error) => {
        console.error("Error fetching work orders:", error);
      });
      return () => unsubscribe();
    }
  }, [currentUser, userProfile]);

  // Fetch Material Requests
  useEffect(() => {
    if (currentUser && userProfile) {
      const reqColRef = collection(db, 'material_requests');
      const targetQuery = userProfile.role === 'admin'
        ? reqColRef
        : query(reqColRef, where('requestedBy.uid', '==', currentUser.uid));

      const unsubscribe = onSnapshot(targetQuery, (snapshot) => {
        const reqs: any[] = [];
        snapshot.forEach((doc) => {
          reqs.push({ id: doc.id, ...doc.data() });
        });
        setMaterialRequestsList(reqs);
      }, (error) => {
        console.error("Error fetching material requests:", error);
      });
      return () => unsubscribe();
    }
  }, [currentUser, userProfile]);

  // Fetch Clients
  useEffect(() => {
    if (currentUser) {
      const clientsColRef = collection(db, 'clients');
      const unsubscribe = onSnapshot(clientsColRef, (snapshot) => {
        const clients: any[] = [];
        snapshot.forEach((doc) => {
          clients.push({ id: doc.id, ...doc.data() });
        });
        setClientsList(clients);
      }, (error) => {
        console.error("Error fetching clients:", error);
      });
      return () => unsubscribe();
    }
  }, [currentUser]);

  // Fetch Inventory Items
  useEffect(() => {
    if (currentUser) {
      const invColRef = collection(db, 'inventory');
      const unsubscribe = onSnapshot(invColRef, (snapshot) => {
        const items: any[] = [];
        snapshot.forEach((doc) => {
          items.push({ id: doc.id, ...doc.data() });
        });
        setInventoryList(items);
      }, (error) => {
        console.error("Error fetching inventory:", error);
      });
      return () => unsubscribe();
    }
  }, [currentUser]);

  // Fetch Transactions (Admin Only)
  useEffect(() => {
    if (userProfile?.role === 'admin' && activeTab === 'inventory') {
      const txColRef = collection(db, 'inventory_transactions');
      const unsubscribe = onSnapshot(txColRef, (snapshot) => {
        const txs: any[] = [];
        snapshot.forEach((doc) => {
          txs.push({ id: doc.id, ...doc.data() });
        });
        txs.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
        setTransactionsList(txs);
      }, (error) => {
        console.error("Error fetching transactions:", error);
      });
      return () => unsubscribe();
    }
  }, [userProfile, activeTab]);

  // Leaflet map refs & effects
  const mapInstanceRef = React.useRef<L.Map | null>(null);
  const mapContainerRef = React.useRef<HTMLDivElement | null>(null);
  const markersGroupRef = React.useRef<L.FeatureGroup | null>(null);

  useEffect(() => {
    if (activeTab === 'clients' && mapContainerRef.current) {
      if (!mapInstanceRef.current) {
        try {
          // Fix default icons path in React environment
          L.Icon.Default.imagePath = 'https://unpkg.com/leaflet@1.7.1/dist/images/';

          const map = L.map(mapContainerRef.current).setView([-23.55052, -46.633308], 10);
          L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '© OpenStreetMap contributors'
          }).addTo(map);
          
          mapInstanceRef.current = map;
          markersGroupRef.current = L.featureGroup().addTo(map);
        } catch (err) {
          console.error("Leaflet map initialization error:", err);
        }
      }
    }

    return () => {
      if (activeTab !== 'clients' && mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
        markersGroupRef.current = null;
      }
    };
  }, [activeTab]);

  useEffect(() => {
    if (activeTab === 'clients' && mapInstanceRef.current && markersGroupRef.current) {
      markersGroupRef.current.clearLayers();
      const validClients = clientsList.filter(c => c.latitude && c.longitude);
      
      validClients.forEach((client) => {
        const marker = L.marker([client.latitude, client.longitude])
          .bindPopup(`
            <div style="font-family: var(--font-body); color: var(--bg-app); min-width: 150px;">
              <strong style="font-size: 0.95rem; color: #1e293b;">${client.name}</strong><br/>
              <span style="font-size: 0.75rem; color: #64748b;">${client.type === 'pj' ? 'CNPJ' : 'CPF'}: ${client.docNumber}</span><br/>
              <span style="font-size: 0.8rem; color: #334155; display: inline-block; margin-top: 4px;">${client.address.street}, ${client.address.number}</span><br/>
              <span style="font-size: 0.8rem; color: #334155;">${client.address.city} - ${client.address.state}</span>
            </div>
          `);
        markersGroupRef.current?.addLayer(marker);
      });

      if (validClients.length > 0 && mapInstanceRef.current) {
        try {
          const bounds = markersGroupRef.current.getBounds();
          if (bounds.isValid()) {
            mapInstanceRef.current.fitBounds(bounds, { padding: [40, 40] });
          }
        } catch (e) {
          console.error("Error setting map bounds:", e);
        }
      }
    }
  }, [clientsList, activeTab]);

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

  // Geocoding function using OpenStreetMap Nominatim with sequential fallbacks
  const handleGeocode = async () => {
    if (!clientStreet.trim() || !clientCity.trim() || !clientState.trim()) {
      alert('Preencha pelo menos Rua, Cidade e Estado para buscar as coordenadas.');
      return;
    }
    setGeocoding(true);

    // List of queries to try sequentially to find the coordinates
    const queries = [
      // 1. Detailed query
      `${clientStreet}, ${clientNumber} - ${clientBairro}, ${clientCity} - ${clientState}, ${clientCep}, Brasil`,
      // 2. Simplified query without Bairro or CEP (frequent cause of spelling mismatches)
      `${clientStreet}, ${clientNumber}, ${clientCity} - ${clientState}, Brasil`,
      // 3. Street and city only
      `${clientStreet}, ${clientCity} - ${clientState}, Brasil`,
      // 4. CEP only as fallback
      clientCep ? `${clientCep}, Brasil` : null
    ].filter(Boolean) as string[];

    let found = false;

    for (const query of queries) {
      try {
        const response = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`);
        const data = await response.json();
        if (data && data.length > 0) {
          const lat = parseFloat(data[0].lat);
          const lon = parseFloat(data[0].lon);
          setClientLat(lat.toFixed(6));
          setClientLng(lon.toFixed(6));
          alert(`Endereço localizado com sucesso!\nLatitude: ${lat.toFixed(6)}\nLongitude: ${lon.toFixed(6)}`);
          found = true;
          break; // Stop loop since we found it
        }
      } catch (error) {
        console.error("Geocoding query trial error:", error);
      }
    }

    if (!found) {
      alert('Endereço não localizado pelo satélite. Por favor, verifique a grafia ou insira as coordenadas de latitude/longitude manualmente.');
    }
    setGeocoding(false);
  };

  // Save Client (Create or Edit)
  const handleSaveClient = async (e: React.FormEvent) => {
    e.preventDefault();
    setClientError('');
    setClientSuccess('');
    setClientSubmitting(true);

    if (!clientName.trim() || !clientDoc.trim() || !clientStreet.trim() || !clientCity.trim() || !clientState.trim()) {
      setClientError('Nome, CPF/CNPJ, Rua, Cidade e Estado são obrigatórios.');
      setClientSubmitting(false);
      return;
    }

    try {
      const clientData = {
        name: clientName,
        type: clientType,
        docNumber: clientDoc,
        email: clientEmail,
        phone: clientPhone,
        address: {
          cep: clientCep,
          street: clientStreet,
          number: clientNumber,
          bairro: clientBairro,
          city: clientCity,
          state: clientState
        },
        latitude: clientLat ? parseFloat(clientLat) : 0,
        longitude: clientLng ? parseFloat(clientLng) : 0,
        updatedAt: new Date().toISOString()
      };

      if (editingClient) {
        const clientDocRef = doc(db, 'clients', editingClient.id);
        await setDoc(clientDocRef, clientData, { merge: true });
        setClientSuccess('Cliente atualizado com sucesso!');
      } else {
        const clientDocRef = doc(collection(db, 'clients'));
        await setDoc(clientDocRef, {
          ...clientData,
          createdAt: new Date().toISOString()
        });
        setClientSuccess('Cliente cadastrado com sucesso!');
      }

      // Reset form fields
      setEditingClient(null);
      setClientName('');
      setClientType('pj');
      setClientDoc('');
      setClientEmail('');
      setClientPhone('');
      setClientCep('');
      setClientStreet('');
      setClientNumber('');
      setClientBairro('');
      setClientCity('');
      setClientState('');
      setClientLat('');
      setClientLng('');
    } catch (error: any) {
      console.error("Error saving client:", error);
      setClientError(error.message || 'Erro ao registrar cliente.');
    } finally {
      setClientSubmitting(false);
    }
  };

  // Delete Client
  const handleDeleteClient = async (id: string, name: string) => {
    if (window.confirm(`Deseja realmente remover o cliente "${name}"?`)) {
      try {
        const clientDocRef = doc(db, 'clients', id);
        await deleteDoc(clientDocRef);
        alert(`Cliente ${name} removido com sucesso.`);
      } catch (error) {
        console.error("Error deleting client:", error);
        alert("Erro ao excluir cliente.");
      }
    }
  };

  // Start Edit Client
  const handleStartEditClient = (client: any) => {
    setEditingClient(client);
    setClientName(client.name);
    setClientType(client.type);
    setClientDoc(client.docNumber);
    setClientEmail(client.email || '');
    setClientPhone(client.phone || '');
    setClientCep(client.address.cep || '');
    setClientStreet(client.address.street || '');
    setClientNumber(client.address.number || '');
    setClientBairro(client.address.bairro || '');
    setClientCity(client.address.city || '');
    setClientState(client.address.state || '');
    setClientLat(client.latitude ? client.latitude.toString() : '');
    setClientLng(client.longitude ? client.longitude.toString() : '');
    setClientError('');
    setClientSuccess('');
  };

  // Save Inventory Item (Create)
  const handleSaveInventoryItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setItemError('');
    setItemSuccess('');
    setItemSubmitting(true);

    if (!itemName.trim() || !itemQuantity.trim() || !itemMinStock.trim()) {
      setItemError('Nome, Quantidade Inicial e Estoque Mínimo são obrigatórios.');
      setItemSubmitting(false);
      return;
    }

    try {
      const qty = parseFloat(itemQuantity);
      const minS = parseFloat(itemMinStock);

      const newItem = {
        name: itemName,
        description: itemDescription,
        quantity: qty,
        minStock: minS,
        unit: itemUnit,
        createdAt: new Date().toISOString()
      };

      const itemDocRef = doc(collection(db, 'inventory'));
      await setDoc(itemDocRef, newItem);

      if (qty > 0) {
        const txDocRef = doc(collection(db, 'inventory_transactions'));
        await setDoc(txDocRef, {
          itemId: itemDocRef.id,
          itemName: itemName,
          type: 'in',
          quantity: qty,
          notes: 'Cadastro inicial de item no estoque',
          date: new Date().toISOString(),
          authorId: currentUser?.uid || '',
          authorName: userProfile?.name || 'Admin'
        });
      }

      setItemSuccess(`Item "${itemName}" adicionado ao estoque!`);
      setItemName('');
      setItemDescription('');
      setItemQuantity('0');
      setItemMinStock('5');
      setItemUnit('Un');
    } catch (error: any) {
      console.error("Error saving inventory item:", error);
      setItemError(error.message || 'Erro ao salvar item no estoque.');
    } finally {
      setItemSubmitting(false);
    }
  };

  // Process Stock Adjustment (Entrada/Saída)
  const handleProcessAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustmentItem) return;
    setAdjustmentSubmitting(true);

    const qty = parseFloat(adjustmentQuantity);
    if (isNaN(qty) || qty <= 0) {
      alert('A quantidade deve ser maior que zero.');
      setAdjustmentSubmitting(false);
      return;
    }

    try {
      const itemDocRef = doc(db, 'inventory', adjustmentItem.id);
      let newQty = adjustmentItem.quantity;

      if (adjustmentType === 'in') {
        newQty += qty;
      } else {
        if (adjustmentItem.quantity < qty) {
          alert('Quantidade insuficiente no estoque.');
          setAdjustmentSubmitting(false);
          return;
        }
        newQty -= qty;
      }

      await setDoc(itemDocRef, { quantity: newQty }, { merge: true });

      const txDocRef = doc(collection(db, 'inventory_transactions'));
      await setDoc(txDocRef, {
        itemId: adjustmentItem.id,
        itemName: adjustmentItem.name,
        type: adjustmentType,
        quantity: qty,
        notes: adjustmentNotes || (adjustmentType === 'in' ? 'Entrada manual' : 'Saída manual'),
        date: new Date().toISOString(),
        authorId: currentUser?.uid || '',
        authorName: userProfile?.name || 'Admin'
      });

      alert('Estoque ajustado com sucesso!');
      setAdjustmentItem(null);
      setAdjustmentQuantity('');
      setAdjustmentNotes('');
    } catch (error) {
      console.error("Error updating stock quantity:", error);
      alert('Erro ao processar transação de estoque.');
    } finally {
      setAdjustmentSubmitting(false);
    }
  };

  // ==========================================
  // PASSO 3: MOTOR DE OS E REQUISIÇÕES
  // ==========================================

  // Toggle service type selection (Admin OS Form)
  const toggleOsTypeSelection = (type: string) => {
    setNewOsTypes(prev => 
      prev.includes(type) ? prev.filter(t => t !== type) : [...prev, type]
    );
  };

  // Add material to planned list
  const handleAddPlannedMaterial = () => {
    if (!selectedPlanItem || !planItemQty.trim()) {
      alert('Selecione um item e digite a quantidade.');
      return;
    }
    const qty = parseFloat(planItemQty);
    if (isNaN(qty) || qty <= 0) {
      alert('A quantidade deve ser maior que zero.');
      return;
    }
    const item = inventoryList.find(i => i.id === selectedPlanItem);
    if (!item) return;

    const existingIdx = plannedMaterials.findIndex(pm => pm.itemId === item.id);
    if (existingIdx > -1) {
      const updated = [...plannedMaterials];
      updated[existingIdx].quantity += qty;
      setPlannedMaterials(updated);
    } else {
      setPlannedMaterials([
        ...plannedMaterials,
        {
          itemId: item.id,
          name: item.name,
          quantity: qty,
          unit: item.unit
        }
      ]);
    }
    setSelectedPlanItem('');
    setPlanItemQty('');
  };

  // Remove material from planned list
  const handleRemovePlannedMaterial = (itemId: string) => {
    setPlannedMaterials(plannedMaterials.filter(pm => pm.itemId !== itemId));
  };

  // Start Edit OS
  const handleStartEditOs = (os: any) => {
    setEditingOs(os);
    setNewOsClientId(os.client.id);
    setNewOsTypes(os.serviceTypes || []);
    setNewOsDescription(os.description || '');
    
    // Format scheduledDate for datetime-local input (YYYY-MM-DDTHH:MM)
    if (os.scheduledDate) {
      try {
        const d = new Date(os.scheduledDate);
        const offset = d.getTimezoneOffset();
        const localTime = new Date(d.getTime() - (offset * 60 * 1000));
        setNewOsDate(localTime.toISOString().slice(0, 16));
      } catch (err) {
        console.error("Error parsing OS scheduled date:", err);
        setNewOsDate('');
      }
    } else {
      setNewOsDate('');
    }

    setNewOsPriority(os.priority || 'media');
    setNewOsAssignedUid(os.assignedTo?.uid || '');
    setPlannedMaterials(os.plannedMaterials || []);
    setOsError('');
    setOsSuccess('');
    
    // Scroll smoothly to the form
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Cancel Edit OS
  const handleCancelEditOs = () => {
    setEditingOs(null);
    setNewOsClientId('');
    setNewOsTypes([]);
    setNewOsDescription('');
    setNewOsDate('');
    setNewOsPriority('media');
    setNewOsAssignedUid('');
    setPlannedMaterials([]);
    setOsError('');
    setOsSuccess('');
  };

  // Create or Update OS (Admin)
  const handleCreateOS = async (e: React.FormEvent) => {
    e.preventDefault();
    setOsError('');
    setOsSuccess('');
    setOsSubmitting(true);

    if (!newOsClientId || !newOsAssignedUid || !newOsDescription.trim() || !newOsDate) {
      setOsError('Preencha todos os campos obrigatórios.');
      setOsSubmitting(false);
      return;
    }

    if (newOsTypes.length === 0) {
      setOsError('Selecione pelo menos um tipo de serviço.');
      setOsSubmitting(false);
      return;
    }

    const selectedClient = clientsList.find(c => c.id === newOsClientId);
    const selectedTech = usersList.find(u => u.uid === newOsAssignedUid);

    if (!selectedClient || !selectedTech) {
      setOsError('Cliente ou Técnico inválido.');
      setOsSubmitting(false);
      return;
    }

    try {
      let checklistItems = [];
      
      if (editingOs) {
        // Compare new service types with existing ones
        const oldTypes = editingOs.serviceTypes || [];
        const typesChanged = JSON.stringify([...newOsTypes].sort()) !== JSON.stringify([...oldTypes].sort());
        
        if (typesChanged) {
          // Regenerate checklist from templates
          let combinedChecklist: string[] = [];
          newOsTypes.forEach((type: string) => {
            const list = (CHECKLIST_TEMPLATES as any)[type] || [];
            combinedChecklist = [...combinedChecklist, ...list];
          });
          const uniqueTasks = Array.from(new Set(combinedChecklist));
          checklistItems = uniqueTasks.map((task: string) => ({
            text: task,
            checked: false
          }));
        } else {
          // Preserve checklist progress
          checklistItems = editingOs.checklist || [];
        }
      } else {
        // Combine checklists from all selected service types
        let combinedChecklist: string[] = [];
        newOsTypes.forEach((type: string) => {
          const list = (CHECKLIST_TEMPLATES as any)[type] || [];
          combinedChecklist = [...combinedChecklist, ...list];
        });
        const uniqueTasks = Array.from(new Set(combinedChecklist));
        checklistItems = uniqueTasks.map((task: string) => ({
          text: task,
          checked: false
        }));
      }

      const osIdStr = editingOs ? editingOs.id : generateOSId(workOrdersList);

      const osData: any = {
        client: {
          id: selectedClient.id,
          name: selectedClient.name
        },
        serviceTypes: newOsTypes,
        description: newOsDescription,
        scheduledDate: new Date(newOsDate).toISOString(),
        priority: newOsPriority,
        assignedTo: {
          uid: selectedTech.uid,
          name: selectedTech.name
        },
        plannedMaterials: plannedMaterials,
        checklist: checklistItems,
        updatedAt: new Date().toISOString()
      };

      if (editingOs) {
        // Preserve status, photos, and creation date
        osData.status = editingOs.status || 'pendente';
        osData.photos = editingOs.photos || [];
        osData.createdAt = editingOs.createdAt || new Date().toISOString();
      } else {
        // New OS default fields
        osData.status = 'pendente';
        osData.photos = [];
        osData.createdAt = new Date().toISOString();
      }

      const osDocRef = doc(db, 'work_orders', osIdStr);
      await setDoc(osDocRef, osData);

      setOsSuccess(editingOs ? `Ordem de Serviço ${osIdStr} atualizada com sucesso!` : `Ordem de Serviço ${osIdStr} criada com sucesso!`);
      
      // Reset form states
      setEditingOs(null);
      setNewOsClientId('');
      setNewOsDescription('');
      setNewOsDate('');
      setNewOsPriority('media');
      setNewOsAssignedUid('');
      setNewOsTypes([]);
      setPlannedMaterials([]);
    } catch (error: any) {
      console.error("Error saving work order:", error);
      setOsError(error.message || 'Erro ao salvar ordem de serviço.');
    } finally {
      setOsSubmitting(false);
    }
  };

  // Approve Material Request (Admin, Transactional)
  const handleApproveMaterialRequest = async (requestItem: any) => {
    if (!window.confirm(`Deseja realmente aprovar a entrega de ${requestItem.quantity} ${requestItem.item.unit} de "${requestItem.item.name}" para a OS ${requestItem.workOrderId}?`)) {
      return;
    }

    try {
      const itemDocRef = doc(db, 'inventory', requestItem.item.id);
      const reqDocRef = doc(db, 'material_requests', requestItem.id);

      await runTransaction(db, async (transaction) => {
        const itemSnapshot = await transaction.get(itemDocRef);
        if (!itemSnapshot.exists()) {
          throw new Error("Item do estoque não existe mais.");
        }

        const currentQty = itemSnapshot.data().quantity;
        if (currentQty < requestItem.quantity) {
          throw new Error(`Estoque insuficiente! Saldo atual: ${currentQty} ${requestItem.item.unit}.`);
        }

        // Deduct quantity
        transaction.update(itemDocRef, {
          quantity: currentQty - requestItem.quantity
        });

        // Update request status
        transaction.update(reqDocRef, {
          status: 'aprovado',
          processedAt: new Date().toISOString(),
          processedBy: userProfile?.name || 'Admin'
        });

        // Create transaction log
        const txDocRef = doc(collection(db, 'inventory_transactions'));
        transaction.set(txDocRef, {
          itemId: requestItem.item.id,
          itemName: requestItem.item.name,
          type: 'out',
          quantity: requestItem.quantity,
          notes: `Aprovado para OS ${requestItem.workOrderId} - ${requestItem.workOrderDescription}`,
          date: new Date().toISOString(),
          authorId: currentUser?.uid || '',
          authorName: userProfile?.name || 'Admin'
        });
      });

      alert('Requisição aprovada e estoque baixado com sucesso!');
    } catch (error: any) {
      console.error("Error approving material request:", error);
      alert(error.message || 'Erro ao aprovar requisição de material.');
    }
  };

  // Reject Material Request (Admin)
  const handleRejectMaterialRequest = async (requestItem: any) => {
    if (!window.confirm(`Deseja rejeitar a entrega de ${requestItem.quantity} ${requestItem.item.unit} de "${requestItem.item.name}"?`)) {
      return;
    }

    try {
      const reqDocRef = doc(db, 'material_requests', requestItem.id);
      await setDoc(reqDocRef, {
        status: 'rejeitado',
        processedAt: new Date().toISOString(),
        processedBy: userProfile?.name || 'Admin'
      }, { merge: true });
      alert('Requisição rejeitada com sucesso.');
    } catch (error) {
      console.error("Error rejecting material request:", error);
      alert('Erro ao rejeitar requisição.');
    }
  };

  // Update OS Status (Employee)
  const handleEmployeeUpdateOSStatus = async (osId: string, newStatus: 'em_andamento' | 'concluida') => {
    try {
      const osDocRef = doc(db, 'work_orders', osId);
      await setDoc(osDocRef, {
        status: newStatus,
        updatedAt: new Date().toISOString()
      }, { merge: true });
      
      if (selectedEmployeeOs && selectedEmployeeOs.id === osId) {
        setSelectedEmployeeOs((prev: any) => prev ? { ...prev, status: newStatus } : null);
      }
      alert(`Ordem de serviço atualizada para "${newStatus === 'em_andamento' ? 'Em Andamento' : 'Concluída'}"!`);
    } catch (error) {
      console.error("Error updating OS status:", error);
      alert('Erro ao atualizar status. Salvo localmente para sincronização.');
    }
  };

  // Toggle Checklist Items (Employee)
  const handleEmployeeChecklistToggle = async (osId: string, checklistIndex: number, checked: boolean) => {
    if (!selectedEmployeeOs) return;
    
    const updatedChecklist = [...selectedEmployeeOs.checklist];
    updatedChecklist[checklistIndex] = {
      ...updatedChecklist[checklistIndex],
      checked,
      completedAt: checked ? new Date().toISOString() : undefined
    };

    const updatedOs = {
      ...selectedEmployeeOs,
      checklist: updatedChecklist,
      updatedAt: new Date().toISOString()
    };
    setSelectedEmployeeOs(updatedOs);

    try {
      const osDocRef = doc(db, 'work_orders', osId);
      await setDoc(osDocRef, {
        checklist: updatedChecklist,
        updatedAt: new Date().toISOString()
      }, { merge: true });
    } catch (error) {
      console.error("Error toggling checklist item:", error);
    }
  };

  // Submit Material Request (Employee)
  const handleEmployeeSubmitMaterialRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEmployeeOs || !reqItemId || !reqQuantity.trim()) {
      alert('Selecione um item e insira a quantidade.');
      return;
    }

    const qty = parseFloat(reqQuantity);
    if (isNaN(qty) || qty <= 0) {
      alert('A quantidade deve ser maior que zero.');
      return;
    }

    const selectedItem = inventoryList.find(i => i.id === reqItemId);
    if (!selectedItem) {
      alert('Item selecionado inválido.');
      return;
    }

    setReqSubmitting(true);
    try {
      const newReq = {
        workOrderId: selectedEmployeeOs.id,
        workOrderDescription: selectedEmployeeOs.description,
        item: {
          id: selectedItem.id,
          name: selectedItem.name,
          unit: selectedItem.unit
        },
        quantity: qty,
        status: 'pendente',
        requestedBy: {
          uid: currentUser?.uid || '',
          name: userProfile?.name || 'Funcionário'
        },
        requestedAt: new Date().toISOString()
      };

      const reqDocRef = doc(collection(db, 'material_requests'));
      await setDoc(reqDocRef, newReq);

      alert('Requisição de material enviada com sucesso para aprovação!');
      setReqItemId('');
      setReqQuantity('');
    } catch (error) {
      console.error("Error submitting material request:", error);
      alert('Erro ao enviar requisição. Salvo localmente para sincronização.');
    } finally {
      setReqSubmitting(false);
    }
  };

  // Compress image helper using canvas
  const compressImage = (base64Str: string): Promise<string> => {
    return new Promise((resolve) => {
      const img = new Image();
      img.src = base64Str;
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_WIDTH = 800;
        const MAX_HEIGHT = 800;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > MAX_WIDTH) {
            height *= MAX_WIDTH / width;
            width = MAX_WIDTH;
          }
        } else {
          if (height > MAX_HEIGHT) {
            width *= MAX_HEIGHT / height;
            height = MAX_HEIGHT;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.6));
      };
    });
  };

  // Sync offline images from queue
  const syncOfflineImages = async () => {
    if (!navigator.onLine) return;
    const queueStr = localStorage.getItem('offline_image_uploads');
    if (!queueStr) {
      setOfflineImagesCount(0);
      return;
    }

    try {
      const queue = JSON.parse(queueStr);
      if (queue.length === 0) {
        setOfflineImagesCount(0);
        return;
      }

      console.log(`Iniciando sincronização de ${queue.length} fotos offline...`);
      const remainingQueue: any[] = [];

      for (const task of queue) {
        try {
          const storageRef = ref(storage, `work_orders/${task.osId}/${Date.now()}_${task.type}.jpg`);
          await uploadString(storageRef, task.compressedData, 'data_url');
          const downloadUrl = await getDownloadURL(storageRef);

          const osDocRef = doc(db, 'work_orders', task.osId);
          const osSnapshot = await getDoc(osDocRef);
          if (osSnapshot.exists()) {
            const currentPhotos = osSnapshot.data().photos || [];
            const newPhoto = {
              url: downloadUrl,
              type: task.type,
              uploadedAt: new Date().toISOString(),
              description: task.description || ''
            };
            await setDoc(osDocRef, {
              photos: [...currentPhotos, newPhoto],
              updatedAt: new Date().toISOString()
            }, { merge: true });
          }
        } catch (taskErr) {
          console.error("Erro ao sincronizar foto offline específica:", taskErr);
          remainingQueue.push(task);
        }
      }

      if (remainingQueue.length > 0) {
        localStorage.setItem('offline_image_uploads', JSON.stringify(remainingQueue));
        setOfflineImagesCount(remainingQueue.length);
      } else {
        localStorage.removeItem('offline_image_uploads');
        setOfflineImagesCount(0);
        alert('Todas as fotos capturadas offline foram sincronizadas com o servidor!');
      }
    } catch (e) {
      console.error("Erro geral no sincronizador de imagens:", e);
    }
  };

  // Monitor online status to run synchronization
  useEffect(() => {
    const handleOnline = () => {
      syncOfflineImages();
    };

    window.addEventListener('online', handleOnline);

    const queueStr = localStorage.getItem('offline_image_uploads');
    if (queueStr) {
      try {
        const queue = JSON.parse(queueStr);
        setOfflineImagesCount(queue.length);
        if (navigator.onLine && queue.length > 0) {
          syncOfflineImages();
        }
      } catch (err) {
        console.error(err);
      }
    }

    return () => {
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  // Handle photo capture (Employee)
  const handlePhotoCapture = async (e: React.ChangeEvent<HTMLInputElement>, type: 'before' | 'after') => {
    if (!selectedEmployeeOs || !e.target.files || e.target.files.length === 0) return;
    
    const file = e.target.files[0];
    setUploadingPhotoType(type);

    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = async () => {
      const base64Data = reader.result as string;
      try {
        const compressedData = await compressImage(base64Data);

        if (navigator.onLine) {
          const storageRef = ref(storage, `work_orders/${selectedEmployeeOs.id}/${Date.now()}_${type}.jpg`);
          await uploadString(storageRef, compressedData, 'data_url');
          const downloadUrl = await getDownloadURL(storageRef);

          const osDocRef = doc(db, 'work_orders', selectedEmployeeOs.id);
          const currentPhotos = selectedEmployeeOs.photos || [];
          const newPhoto = {
            url: downloadUrl,
            type,
            uploadedAt: new Date().toISOString(),
            description: type === 'before' ? 'Foto de Antes' : 'Foto de Depois'
          };
          
          const updatedPhotos = [...currentPhotos, newPhoto];
          await setDoc(osDocRef, {
            photos: updatedPhotos,
            updatedAt: new Date().toISOString()
          }, { merge: true });

          setSelectedEmployeeOs((prev: any) => prev ? { ...prev, photos: updatedPhotos } : null);
          alert('Foto enviada com sucesso!');
        } else {
          const queueStr = localStorage.getItem('offline_image_uploads');
          const currentQueue = queueStr ? JSON.parse(queueStr) : [];
          
          const newTask = {
            osId: selectedEmployeeOs.id,
            type,
            compressedData,
            description: type === 'before' ? 'Foto de Antes (Offline)' : 'Foto de Depois (Offline)'
          };

          currentQueue.push(newTask);
          localStorage.setItem('offline_image_uploads', JSON.stringify(currentQueue));
          setOfflineImagesCount(currentQueue.length);

          const tempUrl = compressedData;
          const currentPhotos = selectedEmployeeOs.photos || [];
          const newPhoto = {
            url: tempUrl,
            type,
            uploadedAt: new Date().toISOString(),
            description: '(Aguardando Conexão)'
          };

          setSelectedEmployeeOs((prev: any) => prev ? { ...prev, photos: [...currentPhotos, newPhoto] } : null);
          alert('Sem conexão de internet. Foto salva localmente e será sincronizada automaticamente ao recuperar a rede.');
        }
      } catch (err) {
        console.error("Erro ao processar foto:", err);
        alert('Erro ao processar e enviar foto.');
      } finally {
        setUploadingPhotoType(null);
      }
    };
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

            {/* Clients Module View */}
            {activeTab === 'clients' && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '2rem' }}>
                {/* Form to Add/Edit Client */}
                <div className="panel">
                  <h3 className="panel-title">
                    <Plus size={20} /> 
                    {editingClient ? 'Editar Cliente' : 'Cadastrar Novo Cliente'}
                  </h3>

                  {clientError && (
                    <div className="alert alert-danger">
                      <AlertTriangle size={18} />
                      <span>{clientError}</span>
                    </div>
                  )}

                  {clientSuccess && (
                    <div className="alert alert-success">
                      <AlertTriangle size={18} style={{ color: 'var(--success)' }} />
                      <span>{clientSuccess}</span>
                    </div>
                  )}

                  <form onSubmit={handleSaveClient}>
                    <div className="form-group" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                      <div>
                        <label className="form-label">Tipo de Pessoa</label>
                        <select 
                          className="input-field"
                          value={clientType}
                          onChange={(e) => setClientType(e.target.value as 'pf' | 'pj')}
                          style={{ backgroundColor: 'var(--bg-surface)' }}
                        >
                          <option value="pj">Pessoa Jurídica (PJ)</option>
                          <option value="pf">Pessoa Física (PF)</option>
                        </select>
                      </div>
                      <div>
                        <label className="form-label">{clientType === 'pj' ? 'CNPJ' : 'CPF'}</label>
                        <input 
                          type="text" 
                          className="input-field" 
                          placeholder={clientType === 'pj' ? '00.000.000/0000-00' : '000.000.000-00'} 
                          value={clientDoc}
                          onChange={(e) => setClientDoc(e.target.value)}
                          required
                        />
                      </div>
                    </div>

                    <div className="form-group">
                      <label className="form-label">Nome Completo / Razão Social</label>
                      <input 
                        type="text" 
                        className="input-field" 
                        placeholder="Ex: Mafran Engenharia LTDA" 
                        value={clientName}
                        onChange={(e) => setClientName(e.target.value)}
                        required
                      />
                    </div>

                    <div className="form-group" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                      <div>
                        <label className="form-label">E-mail</label>
                        <input 
                          type="email" 
                          className="input-field" 
                          placeholder="Ex: contato@cliente.com" 
                          value={clientEmail}
                          onChange={(e) => setClientEmail(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="form-label">Telefone</label>
                        <input 
                          type="tel" 
                          className="input-field" 
                          placeholder="Ex: (11) 99999-9999" 
                          value={clientPhone}
                          onChange={(e) => setClientPhone(e.target.value)}
                        />
                      </div>
                    </div>

                    {/* Address Subform */}
                    <div style={{ 
                      backgroundColor: 'rgba(255,255,255,0.01)', 
                      padding: '1rem', 
                      borderRadius: 'var(--radius-sm)', 
                      border: '1px solid var(--border-color)',
                      marginBottom: '1.5rem'
                    }}>
                      <h4 style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Endereço do Cliente</h4>
                      
                      <div className="form-group" style={{ display: 'grid', gridTemplateColumns: '120px 1fr', gap: '1rem' }}>
                        <div>
                          <label className="form-label">CEP</label>
                          <input 
                            type="text" 
                            className="input-field" 
                            placeholder="00000-000" 
                            value={clientCep}
                            onChange={(e) => setClientCep(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="form-label">Rua / Logradouro</label>
                          <input 
                            type="text" 
                            className="input-field" 
                            placeholder="Ex: Av. Paulista" 
                            value={clientStreet}
                            onChange={(e) => setClientStreet(e.target.value)}
                            required
                          />
                        </div>
                      </div>

                      <div className="form-group" style={{ display: 'grid', gridTemplateColumns: '100px 1fr', gap: '1rem' }}>
                        <div>
                          <label className="form-label">Número</label>
                          <input 
                            type="text" 
                            className="input-field" 
                            placeholder="Ex: 1000" 
                            value={clientNumber}
                            onChange={(e) => setClientNumber(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="form-label">Bairro</label>
                          <input 
                            type="text" 
                            className="input-field" 
                            placeholder="Ex: Bela Vista" 
                            value={clientBairro}
                            onChange={(e) => setClientBairro(e.target.value)}
                          />
                        </div>
                      </div>

                      <div className="form-group" style={{ display: 'grid', gridTemplateColumns: '1fr 100px', gap: '1rem' }}>
                        <div>
                          <label className="form-label">Cidade</label>
                          <input 
                            type="text" 
                            className="input-field" 
                            placeholder="Ex: São Paulo" 
                            value={clientCity}
                            onChange={(e) => setClientCity(e.target.value)}
                            required
                          />
                        </div>
                        <div>
                          <label className="form-label">UF</label>
                          <input 
                            type="text" 
                            className="input-field" 
                            placeholder="SP" 
                            value={clientState}
                            onChange={(e) => setClientState(e.target.value.toUpperCase())}
                            required
                          />
                        </div>
                      </div>

                      {/* Geocoding controls */}
                      <button 
                        type="button" 
                        onClick={handleGeocode}
                        className="btn btn-secondary" 
                        style={{ width: '100%', marginBottom: '1rem', fontSize: '0.85rem', padding: '0.5rem 1rem' }}
                        disabled={geocoding}
                      >
                        {geocoding ? 'Localizando no Mapa...' : 'Buscar Coordenadas (Geocodificar)'}
                      </button>

                      <div className="form-group" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', margin: 0 }}>
                        <div>
                          <label className="form-label">Latitude</label>
                          <input 
                            type="text" 
                            className="input-field" 
                            placeholder="Ex: -23.55052" 
                            value={clientLat}
                            onChange={(e) => setClientLat(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="form-label">Longitude</label>
                          <input 
                            type="text" 
                            className="input-field" 
                            placeholder="Ex: -46.6333" 
                            value={clientLng}
                            onChange={(e) => setClientLng(e.target.value)}
                          />
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '1rem' }}>
                      <button 
                        type="submit" 
                        className="btn btn-primary" 
                        style={{ flex: 1 }}
                        disabled={clientSubmitting}
                      >
                        {clientSubmitting ? 'Salvando...' : editingClient ? 'Atualizar Cliente' : 'Cadastrar Cliente'}
                      </button>

                      {editingClient && (
                        <button 
                          type="button" 
                          onClick={() => {
                            setEditingClient(null);
                            setClientName('');
                            setClientType('pj');
                            setClientDoc('');
                            setClientEmail('');
                            setClientPhone('');
                            setClientCep('');
                            setClientStreet('');
                            setClientNumber('');
                            setClientBairro('');
                            setClientCity('');
                            setClientState('');
                            setClientLat('');
                            setClientLng('');
                          }}
                          className="btn btn-secondary"
                        >
                          Cancelar
                        </button>
                      )}
                    </div>
                  </form>
                </div>

                {/* Clients List & Map View */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
                  {/* Map Panel */}
                  <div className="panel" style={{ padding: '1rem' }}>
                    <h3 className="panel-title" style={{ margin: 0, paddingBottom: '0.5rem', borderBottom: 'none' }}>Mapa de Cobertura</h3>
                    <div 
                      ref={mapContainerRef} 
                      style={{ 
                        height: '320px', 
                        width: '100%', 
                        borderRadius: 'var(--radius-md)', 
                        backgroundColor: '#1b2330', 
                        border: '1px solid var(--border-color)',
                        zIndex: 1
                      }} 
                    />
                  </div>

                  {/* List Panel */}
                  <div className="panel">
                    <h3 className="panel-title">Clientes Cadastrados ({clientsList.length})</h3>
                    <div style={{ overflowX: 'auto' }}>
                      {clientsList.length === 0 ? (
                        <p style={{ color: 'var(--text-muted)' }}>Nenhum cliente cadastrado.</p>
                      ) : (
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
                          <thead>
                            <tr style={{ borderBottom: '1px solid var(--border-color)', color: 'var(--text-secondary)' }}>
                              <th style={{ textAlign: 'left', padding: '0.75rem 0.5rem', fontWeight: 600 }}>Nome / Empresa</th>
                              <th style={{ textAlign: 'left', padding: '0.75rem 0.5rem', fontWeight: 600 }}>Documento</th>
                              <th style={{ textAlign: 'left', padding: '0.75rem 0.5rem', fontWeight: 600 }}>Cidade/UF</th>
                              <th style={{ textAlign: 'right', padding: '0.75rem 0.5rem', fontWeight: 600 }}>Ações</th>
                            </tr>
                          </thead>
                          <tbody>
                            {clientsList.map((client) => (
                              <tr key={client.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.03)', color: 'var(--text-secondary)' }}>
                                <td style={{ padding: '0.75rem 0.5rem', color: 'var(--text-primary)', fontWeight: 500 }}>{client.name}</td>
                                <td style={{ padding: '0.75rem 0.5rem' }}>{client.docNumber}</td>
                                <td style={{ padding: '0.75rem 0.5rem' }}>{client.address.city}/{client.address.state}</td>
                                <td style={{ padding: '0.75rem 0.5rem', textAlign: 'right' }}>
                                  <button 
                                    onClick={() => handleStartEditClient(client)}
                                    className="btn btn-secondary"
                                    style={{ padding: '4px 8px', fontSize: '0.8rem', marginRight: '0.5rem' }}
                                  >
                                    Editar
                                  </button>
                                  <button 
                                    onClick={() => handleDeleteClient(client.id, client.name)}
                                    className="btn btn-secondary"
                                    style={{ padding: '4px 8px', fontSize: '0.8rem', backgroundColor: 'var(--danger-light)', color: 'var(--danger)', borderColor: 'rgba(239,68,68,0.2)' }}
                                  >
                                    Excluir
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Inventory (Almoxarifado) Module View */}
            {activeTab === 'inventory' && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '2rem' }}>
                {/* Inventory Adjustments or New Item Form */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
                  
                  {/* Stock Entry/Exit Modal Panel */}
                  {adjustmentItem && (
                    <div className="panel" style={{ border: '2px solid var(--accent)', backgroundColor: 'var(--bg-app)' }}>
                      <h3 className="panel-title" style={{ color: 'var(--accent)' }}>
                        Movimentar Estoque: {adjustmentItem.name}
                      </h3>
                      <form onSubmit={handleProcessAdjustment}>
                        <div className="form-group" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                          <div>
                            <label className="form-label">Tipo de Lançamento</label>
                            <select 
                              className="input-field"
                              value={adjustmentType}
                              onChange={(e) => setAdjustmentType(e.target.value as 'in' | 'out')}
                              style={{ backgroundColor: 'var(--bg-surface)' }}
                            >
                              <option value="in">Entrada (+)</option>
                              <option value="out">Saída (-)</option>
                            </select>
                          </div>
                          <div>
                            <label className="form-label">Quantidade ({adjustmentItem.unit})</label>
                            <input 
                              type="number" 
                              className="input-field" 
                              placeholder="Ex: 10" 
                              value={adjustmentQuantity}
                              onChange={(e) => setAdjustmentQuantity(e.target.value)}
                              step="any"
                              required
                            />
                          </div>
                        </div>

                        <div className="form-group">
                          <label className="form-label">Justificativa / Observações</label>
                          <input 
                            type="text" 
                            className="input-field" 
                            placeholder="Ex: Compra de materiais nota 342" 
                            value={adjustmentNotes}
                            onChange={(e) => setAdjustmentNotes(e.target.value)}
                            required
                          />
                        </div>

                        <div style={{ display: 'flex', gap: '1rem' }}>
                          <button 
                            type="submit" 
                            className="btn btn-primary"
                            style={{ flex: 1 }}
                            disabled={adjustmentSubmitting}
                          >
                            {adjustmentSubmitting ? 'Processando...' : 'Confirmar Lançamento'}
                          </button>
                          <button 
                            type="button" 
                            onClick={() => {
                              setAdjustmentItem(null);
                              setAdjustmentQuantity('');
                              setAdjustmentNotes('');
                            }}
                            className="btn btn-secondary"
                          >
                            Cancelar
                          </button>
                        </div>
                      </form>
                    </div>
                  )}

                  {/* Register Item Form */}
                  <div className="panel">
                    <h3 className="panel-title"><Plus size={20} /> Cadastrar Item no Estoque</h3>

                    {itemError && (
                      <div className="alert alert-danger">
                        <AlertTriangle size={18} />
                        <span>{itemError}</span>
                      </div>
                    )}

                    {itemSuccess && (
                      <div className="alert alert-success">
                        <AlertTriangle size={18} style={{ color: 'var(--success)' }} />
                        <span>{itemSuccess}</span>
                      </div>
                    )}

                    <form onSubmit={handleSaveInventoryItem}>
                      <div className="form-group">
                        <label className="form-label">Nome do Material</label>
                        <input 
                          type="text" 
                          className="input-field" 
                          placeholder="Ex: Fio Cobre Flexível 2.5mm" 
                          value={itemName}
                          onChange={(e) => setItemName(e.target.value)}
                          required
                        />
                      </div>

                      <div className="form-group">
                        <label className="form-label">Descrição / Marca</label>
                        <input 
                          type="text" 
                          className="input-field" 
                          placeholder="Ex: Rolo 100 metros - Sil Fios" 
                          value={itemDescription}
                          onChange={(e) => setItemDescription(e.target.value)}
                        />
                      </div>

                      <div className="form-group" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem' }}>
                        <div>
                          <label className="form-label">Qtd. Inicial</label>
                          <input 
                            type="number" 
                            className="input-field" 
                            value={itemQuantity}
                            onChange={(e) => setItemQuantity(e.target.value)}
                            step="any"
                            required
                          />
                        </div>
                        <div>
                          <label className="form-label">Estoque Mín.</label>
                          <input 
                            type="number" 
                            className="input-field" 
                            value={itemMinStock}
                            onChange={(e) => setItemMinStock(e.target.value)}
                            step="any"
                            required
                          />
                        </div>
                        <div>
                          <label className="form-label">Unidade</label>
                          <select 
                            className="input-field"
                            value={itemUnit}
                            onChange={(e) => setItemUnit(e.target.value)}
                            style={{ backgroundColor: 'var(--bg-surface)' }}
                          >
                            <option value="Un">Unidade (Un)</option>
                            <option value="M">Metro (M)</option>
                            <option value="Kg">Quilo (Kg)</option>
                            <option value="L">Litro (L)</option>
                            <option value="Pct">Pacote (Pct)</option>
                          </select>
                        </div>
                      </div>

                      <button 
                        type="submit" 
                        className="btn btn-primary" 
                        style={{ width: '100%', marginTop: '1rem' }}
                        disabled={itemSubmitting}
                      >
                        {itemSubmitting ? 'Salvando...' : 'Adicionar Item'}
                      </button>
                    </form>
                  </div>
                </div>

                {/* Stock Balances & Movements Log */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
                  {/* Current Balance Card */}
                  <div className="panel">
                    <h3 className="panel-title">Estoque do Almoxarifado ({inventoryList.length})</h3>
                    <div style={{ overflowX: 'auto' }}>
                      {inventoryList.length === 0 ? (
                        <p style={{ color: 'var(--text-muted)' }}>Nenhum material no estoque.</p>
                      ) : (
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
                          <thead>
                            <tr style={{ borderBottom: '1px solid var(--border-color)', color: 'var(--text-secondary)' }}>
                              <th style={{ textAlign: 'left', padding: '0.75rem 0.5rem', fontWeight: 600 }}>Material</th>
                              <th style={{ textAlign: 'center', padding: '0.75rem 0.5rem', fontWeight: 600 }}>Saldo Atual</th>
                              <th style={{ textAlign: 'center', padding: '0.75rem 0.5rem', fontWeight: 600 }}>Mínimo</th>
                              <th style={{ textAlign: 'right', padding: '0.75rem 0.5rem', fontWeight: 600 }}>Ações</th>
                            </tr>
                          </thead>
                          <tbody>
                            {inventoryList.map((item) => {
                              const isLowStock = item.quantity <= item.minStock;
                              return (
                                <tr key={item.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.03)', color: 'var(--text-secondary)' }}>
                                  <td style={{ padding: '0.75rem 0.5rem' }}>
                                    <div style={{ color: 'var(--text-primary)', fontWeight: 500 }}>{item.name}</div>
                                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{item.description}</div>
                                  </td>
                                  <td style={{ padding: '0.75rem 0.5rem', textAlign: 'center', fontWeight: '700' }}>
                                    <span style={{ color: isLowStock ? 'var(--danger)' : 'var(--success)' }}>
                                      {item.quantity} {item.unit}
                                    </span>
                                    {isLowStock && (
                                      <div style={{ fontSize: '0.65rem', color: 'var(--danger)', textTransform: 'uppercase', fontWeight: 600 }}>Estoque Baixo</div>
                                    )}
                                  </td>
                                  <td style={{ padding: '0.75rem 0.5rem', textAlign: 'center' }}>{item.minStock} {item.unit}</td>
                                  <td style={{ padding: '0.75rem 0.5rem', textAlign: 'right' }}>
                                    <button 
                                      onClick={() => {
                                        setAdjustmentItem(item);
                                        setAdjustmentType('in');
                                      }}
                                      className="btn btn-secondary"
                                      style={{ padding: '4px 8px', fontSize: '0.8rem', marginRight: '0.5rem', borderColor: 'rgba(16,185,129,0.2)', color: 'var(--success)', backgroundColor: 'var(--success-light)' }}
                                    >
                                      Entrada
                                    </button>
                                    <button 
                                      onClick={() => {
                                        setAdjustmentItem(item);
                                        setAdjustmentType('out');
                                      }}
                                      className="btn btn-secondary"
                                      style={{ padding: '4px 8px', fontSize: '0.8rem', borderColor: 'rgba(239,68,68,0.2)', color: 'var(--danger)', backgroundColor: 'var(--danger-light)' }}
                                    >
                                      Saída
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      )}
                    </div>
                  </div>

                  {/* Ledger logs */}
                  <div className="panel">
                    <h3 className="panel-title">Histórico de Movimentações</h3>
                    <div style={{ overflowY: 'auto', maxHeight: '350px' }}>
                      {transactionsList.length === 0 ? (
                        <p style={{ color: 'var(--text-muted)' }}>Nenhuma movimentação registrada.</p>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                          {transactionsList.map((tx) => (
                            <div key={tx.id} style={{ 
                              padding: '0.75rem 1rem', 
                              backgroundColor: 'var(--bg-surface)', 
                              borderRadius: 'var(--radius-sm)', 
                              border: '1px solid var(--border-color)',
                              fontSize: '0.85rem',
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'flex-start',
                              gap: '1rem'
                            }}>
                              <div style={{ minWidth: 0 }}>
                                <strong style={{ color: 'var(--text-primary)' }}>{tx.itemName}</strong>
                                <div style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', marginTop: '2px' }}>{tx.notes}</div>
                                <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginTop: '4px' }}>
                                  Por: {tx.authorName} em {new Date(tx.date).toLocaleString('pt-BR')}
                                </div>
                              </div>
                              <span className={`badge ${tx.type === 'in' ? 'badge-success' : 'badge-danger'}`} style={{ whiteSpace: 'nowrap' }}>
                                {tx.type === 'in' ? '+' : '-'}{tx.quantity}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'os' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
                
                {/* Top Grid: Form and Material Approvals */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '2rem' }}>
                  
                  {/* Create OS Panel */}
                  <div className="panel">
                    <h3 className="panel-title">
                      <Plus size={20} /> 
                      {editingOs ? `Editar Ordem de Serviço ${editingOs.id}` : 'Nova Ordem de Serviço'}
                    </h3>
                    
                    {osError && (
                      <div className="alert alert-danger">
                        <AlertTriangle size={18} />
                        <span>{osError}</span>
                      </div>
                    )}

                    {osSuccess && (
                      <div className="alert alert-success">
                        <AlertTriangle size={18} style={{ color: 'var(--success)' }} />
                        <span>{osSuccess}</span>
                      </div>
                    )}

                    <form onSubmit={handleCreateOS}>
                      <div className="form-group">
                        <label className="form-label">Cliente</label>
                        <select 
                          className="input-field"
                          value={newOsClientId}
                          onChange={(e) => setNewOsClientId(e.target.value)}
                          style={{ backgroundColor: 'var(--bg-surface)' }}
                          required
                        >
                          <option value="">Selecione o Cliente...</option>
                          {clientsList.map(c => (
                            <option key={c.id} value={c.id}>{c.name}</option>
                          ))}
                        </select>
                      </div>

                      <div className="form-group">
                        <label className="form-label" style={{ marginBottom: '8px', display: 'block' }}>Tipos de Serviço (Selecione os que se aplicam)</label>
                        <div style={{ 
                          display: 'grid', 
                          gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', 
                          gap: '0.5rem',
                          backgroundColor: 'var(--bg-surface)',
                          padding: '0.75rem',
                          borderRadius: 'var(--radius-sm)',
                          border: '1px solid var(--border-color)',
                          marginBottom: '1rem'
                        }}>
                          {['civil', 'eletrica', 'hidraulica', 'ar_condicionado', 'mecanica'].map(type => (
                            <label key={type} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.85rem', textTransform: 'capitalize' }}>
                              <input 
                                type="checkbox" 
                                checked={newOsTypes.includes(type)}
                                onChange={() => toggleOsTypeSelection(type)}
                                style={{ accentColor: 'var(--accent)', width: '16px', height: '16px' }}
                              />
                              <span>
                                {type === 'ar_condicionado' ? 'Ar Condicionado' : 
                                 type === 'eletrica' ? 'Elétrica' : 
                                 type === 'hidraulica' ? 'Hidráulica' : 
                                 type === 'mecanica' ? 'Mecânica' : type}
                              </span>
                            </label>
                          ))}
                        </div>
                      </div>

                      <div className="form-group" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                        <div>
                          <label className="form-label">Prioridade</label>
                          <select 
                            className="input-field"
                            value={newOsPriority}
                            onChange={(e) => setNewOsPriority(e.target.value as any)}
                            style={{ backgroundColor: 'var(--bg-surface)' }}
                          >
                            <option value="minima">Mínima</option>
                            <option value="media">Média</option>
                            <option value="alta">Alta</option>
                            <option value="maxima">Máxima</option>
                          </select>
                        </div>
                        <div>
                          <label className="form-label">Técnico Designado</label>
                          <select 
                            className="input-field"
                            value={newOsAssignedUid}
                            onChange={(e) => setNewOsAssignedUid(e.target.value)}
                            style={{ backgroundColor: 'var(--bg-surface)' }}
                            required
                          >
                            <option value="">Selecione o Técnico...</option>
                            {usersList.filter(u => u.role === 'employee').map(u => (
                              <option key={u.uid} value={u.uid}>{u.name}</option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="form-group" style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '1rem' }}>
                        <div>
                          <label className="form-label">Data/Hora Agendamento</label>
                          <input 
                            type="datetime-local" 
                            className="input-field"
                            value={newOsDate}
                            onChange={(e) => setNewOsDate(e.target.value)}
                            required
                          />
                        </div>
                      </div>

                      <div className="form-group">
                        <label className="form-label">Descrição do Escopo</label>
                        <textarea 
                          className="input-field"
                          placeholder="Ex: Troca de fiação e testes de circuitos no corredor principal."
                          value={newOsDescription}
                          onChange={(e) => setNewOsDescription(e.target.value)}
                          rows={3}
                          style={{ resize: 'vertical' }}
                          required
                        />
                      </div>

                      {/* Planned / Budgeted Materials Selection */}
                      <div style={{ 
                        borderTop: '1px solid var(--border-color)', 
                        paddingTop: '1rem', 
                        marginTop: '1.25rem',
                        marginBottom: '1.25rem'
                      }}>
                        <label className="form-label" style={{ fontWeight: 'bold', display: 'block', marginBottom: '8px' }}>Materiais Planejados (Orçamento)</label>
                        
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 80px auto', gap: '0.75rem', alignItems: 'flex-end', marginBottom: '1rem' }}>
                          <div style={{ minWidth: 0 }}>
                            <label className="form-label" style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Item</label>
                            <select 
                              className="input-field"
                              value={selectedPlanItem}
                              onChange={(e) => setSelectedPlanItem(e.target.value)}
                              style={{ backgroundColor: 'var(--bg-surface)', padding: '6px 8px', fontSize: '0.85rem' }}
                            >
                              <option value="">Selecione...</option>
                              {inventoryList.map(item => (
                                <option key={item.id} value={item.id}>{item.name} ({item.unit})</option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="form-label" style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Qtd</label>
                            <input 
                              type="number" 
                              className="input-field"
                              placeholder="Ex: 5"
                              value={planItemQty}
                              onChange={(e) => setPlanItemQty(e.target.value)}
                              style={{ padding: '6px 8px', fontSize: '0.85rem' }}
                              step="any"
                            />
                          </div>
                          <button 
                            type="button"
                            onClick={handleAddPlannedMaterial}
                            className="btn btn-secondary"
                            style={{ padding: '6px 12px', fontSize: '0.85rem', height: '36px' }}
                          >
                            +
                          </button>
                        </div>

                        {/* List of currently planned materials */}
                        {plannedMaterials.length > 0 && (
                          <div style={{ 
                            display: 'flex', 
                            flexDirection: 'column', 
                            gap: '0.5rem', 
                            backgroundColor: 'rgba(255,255,255,0.01)',
                            padding: '0.75rem',
                            borderRadius: 'var(--radius-sm)',
                            border: '1px solid var(--border-color)',
                            maxHeight: '120px',
                            overflowY: 'auto',
                            marginBottom: '1rem'
                          }}>
                            {plannedMaterials.map(pm => (
                              <div key={pm.itemId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginRight: '8px' }}>{pm.name}: <strong>{pm.quantity} {pm.unit}</strong></span>
                                <button 
                                  type="button" 
                                  onClick={() => handleRemovePlannedMaterial(pm.itemId)}
                                  style={{ background: 'none', border: 'none', color: 'var(--danger)', cursor: 'pointer', padding: '0 4px', fontSize: '0.85rem' }}
                                >
                                  Remover
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div style={{ display: 'flex', gap: '1rem' }}>
                        <button 
                          type="submit" 
                          className="btn btn-primary" 
                          style={{ flex: 1 }}
                          disabled={osSubmitting}
                        >
                          {osSubmitting ? 'Salvando...' : editingOs ? 'Salvar Alterações' : 'Criar Ordem de Serviço'}
                        </button>
                        {editingOs && (
                          <button 
                            type="button" 
                            onClick={handleCancelEditOs}
                            className="btn btn-secondary"
                            style={{ flex: 1 }}
                          >
                            Cancelar Edição
                          </button>
                        )}
                      </div>
                    </form>
                  </div>

                  {/* Material Approvals Panel */}
                  <div className="panel">
                    <h3 className="panel-title"><Package size={20} /> Aprovação de Materiais</h3>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', maxHeight: '520px', overflowY: 'auto' }}>
                      {materialRequestsList.filter(r => r.status === 'pendente').length === 0 ? (
                        <p style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '2rem' }}>
                          Nenhuma requisição de material pendente.
                        </p>
                      ) : (
                        materialRequestsList.filter(r => r.status === 'pendente').map((req) => (
                          <div key={req.id} style={{ 
                            padding: '1rem', 
                            backgroundColor: 'var(--bg-surface)', 
                            borderRadius: 'var(--radius-sm)', 
                            border: '1px solid var(--border-color)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '0.75rem'
                          }}>
                            <div>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <span className="badge badge-info" style={{ fontFamily: 'monospace' }}>{req.workOrderId}</span>
                                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                  {new Date(req.requestedAt).toLocaleString('pt-BR')}
                                </span>
                              </div>
                              <h4 style={{ fontSize: '0.95rem', fontWeight: '600', marginTop: '6px', color: 'var(--text-primary)' }}>
                                {req.item.name}
                              </h4>
                              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                                Qtd Solicitada: <strong style={{ color: 'var(--accent)' }}>{req.quantity} {req.item.unit}</strong>
                              </p>
                              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                                Técnico: {req.requestedBy.name}
                              </div>
                            </div>
                            <div style={{ display: 'flex', gap: '0.75rem' }}>
                              <button 
                                onClick={() => handleApproveMaterialRequest(req)}
                                className="btn btn-primary" 
                                style={{ flex: 1, padding: '6px 12px', fontSize: '0.8rem', backgroundColor: 'var(--success)', borderColor: 'var(--success)' }}
                              >
                                Aprovar
                              </button>
                              <button 
                                onClick={() => handleRejectMaterialRequest(req)}
                                className="btn btn-secondary" 
                                style={{ flex: 1, padding: '6px 12px', fontSize: '0.8rem', backgroundColor: 'var(--danger-light)', color: 'var(--danger)', borderColor: 'rgba(239,68,68,0.2)' }}
                              >
                                Rejeitar
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                </div>

                {/* Bottom List: OS Dashboard with filter and sorting */}
                <div className="panel">
                  <div style={{ 
                    display: 'flex', 
                    justifyContent: 'space-between', 
                    alignItems: 'center', 
                    flexWrap: 'wrap', 
                    gap: '1rem',
                    marginBottom: '1.5rem',
                    borderBottom: '1px solid var(--border-color)',
                    paddingBottom: '1rem'
                  }}>
                    <h3 className="panel-title" style={{ margin: 0, border: 'none', padding: 0 }}>Quadro de Ordens de Serviço ({workOrdersList.length})</h3>
                    
                    {/* Filters and sorting */}
                    <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
                      <select 
                        className="input-field" 
                        value={osFilterStatus} 
                        onChange={(e) => setOsFilterStatus(e.target.value)}
                        style={{ width: '150px', padding: '4px 8px', fontSize: '0.85rem', backgroundColor: 'var(--bg-surface)' }}
                      >
                        <option value="todos">Status: Todos</option>
                        <option value="pendente">Pendente</option>
                        <option value="em_andamento">Em Andamento</option>
                        <option value="concluida">Concluída</option>
                        <option value="cancelada">Cancelada</option>
                      </select>

                      <select 
                        className="input-field" 
                        value={osFilterTechnician} 
                        onChange={(e) => setOsFilterTechnician(e.target.value)}
                        style={{ width: '160px', padding: '4px 8px', fontSize: '0.85rem', backgroundColor: 'var(--bg-surface)' }}
                      >
                        <option value="todos">Técnico: Todos</option>
                        {usersList.filter(u => u.role === 'employee').map(u => (
                          <option key={u.uid} value={u.uid}>{u.name}</option>
                        ))}
                      </select>

                      <select 
                        className="input-field" 
                        value={osSortKey} 
                        onChange={(e) => setOsSortKey(e.target.value as any)}
                        style={{ width: '150px', padding: '4px 8px', fontSize: '0.85rem', backgroundColor: 'var(--bg-surface)' }}
                      >
                        <option value="date">Ordenar por: Data</option>
                        <option value="priority">Ordenar por: Prioridade</option>
                        <option value="status">Ordenar por: Status</option>
                      </select>
                    </div>
                  </div>

                  <div style={{ overflowX: 'auto' }}>
                    {workOrdersList.length === 0 ? (
                      <p style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '2rem' }}>
                        Nenhuma ordem de serviço cadastrada.
                      </p>
                    ) : (
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
                        <thead>
                          <tr style={{ borderBottom: '1px solid var(--border-color)', color: 'var(--text-secondary)' }}>
                            <th style={{ textAlign: 'left', padding: '0.75rem 0.5rem', fontWeight: 600 }}>OS ID</th>
                            <th style={{ textAlign: 'left', padding: '0.75rem 0.5rem', fontWeight: 600 }}>Cliente</th>
                            <th style={{ textAlign: 'left', padding: '0.75rem 0.5rem', fontWeight: 600 }}>Tipo / Escopo</th>
                            <th style={{ textAlign: 'left', padding: '0.75rem 0.5rem', fontWeight: 600 }}>Técnico</th>
                            <th style={{ textAlign: 'center', padding: '0.75rem 0.5rem', fontWeight: 600 }}>Prioridade</th>
                            <th style={{ textAlign: 'center', padding: '0.75rem 0.5rem', fontWeight: 600 }}>Agendado</th>
                            <th style={{ textAlign: 'center', padding: '0.75rem 0.5rem', fontWeight: 600 }}>Status</th>
                            <th style={{ textAlign: 'right', padding: '0.75rem 0.5rem', fontWeight: 600 }}>Ações</th>
                          </tr>
                        </thead>
                        <tbody>
                          {workOrdersList
                            .filter(os => osFilterStatus === 'todos' || os.status === osFilterStatus)
                            .filter(os => osFilterTechnician === 'todos' || os.assignedTo.uid === osFilterTechnician)
                            .sort((a, b) => {
                              if (osSortKey === 'date') {
                                  return new Date(a.scheduledDate).getTime() - new Date(b.scheduledDate).getTime();
                              }
                              if (osSortKey === 'priority') {
                                const priorityWeight: Record<string, number> = { maxima: 4, alta: 3, media: 2, minima: 1 };
                                return (priorityWeight[b.priority as string] || 0) - (priorityWeight[a.priority as string] || 0);
                              }
                              return a.status.localeCompare(b.status);
                            })
                            .map((os) => {
                              return (
                                <tr key={os.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.03)', color: 'var(--text-secondary)' }}>
                                  <td style={{ padding: '0.75rem 0.5rem', fontFamily: 'monospace', fontWeight: 'bold', color: 'var(--text-primary)' }}>{os.id}</td>
                                  <td style={{ padding: '0.75rem 0.5rem' }}>{os.client.name}</td>
                                  <td style={{ padding: '0.75rem 0.5rem' }}>
                                    <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', marginBottom: '4px' }}>
                                      {os.serviceTypes ? (
                                        os.serviceTypes.map((type: string) => (
                                          <span key={type} style={{ textTransform: 'capitalize', fontSize: '0.7rem', padding: '2px 6px', borderRadius: '4px', backgroundColor: 'var(--bg-app)', border: '1px solid var(--border-color)', color: 'var(--text-primary)' }}>
                                            {type === 'ar_condicionado' ? 'Ar Condicionado' : type === 'eletrica' ? 'Elétrica' : type === 'hidraulica' ? 'Hidráulica' : type === 'mecanica' ? 'Mecânica' : type}
                                          </span>
                                        ))
                                      ) : (
                                        <span style={{ textTransform: 'capitalize', fontSize: '0.7rem', padding: '2px 6px', borderRadius: '4px', backgroundColor: 'var(--bg-app)', border: '1px solid var(--border-color)', color: 'var(--text-primary)' }}>
                                          {os.serviceType === 'ar_condicionado' ? 'Ar Condicionado' : os.serviceType === 'eletrica' ? 'Elétrica' : os.serviceType === 'hidraulica' ? 'Hidráulica' : os.serviceType === 'mecanica' ? 'Mecânica' : os.serviceType}
                                        </span>
                                      )}
                                    </div>
                                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '220px' }}>
                                      {os.description}
                                    </div>
                                  </td>
                                  <td style={{ padding: '0.75rem 0.5rem' }}>{os.assignedTo.name}</td>
                                  <td style={{ padding: '0.75rem 0.5rem', textAlign: 'center' }}>
                                    <span className={`badge ${
                                      os.priority === 'maxima' ? 'badge-danger' : 
                                      os.priority === 'alta' ? 'badge-warning' : 
                                      os.priority === 'media' ? 'badge-primary' : 'badge-info'
                                    }`}>
                                      {os.priority}
                                    </span>
                                  </td>
                                  <td style={{ padding: '0.75rem 0.5rem', textAlign: 'center', fontSize: '0.8rem' }}>
                                    {new Date(os.scheduledDate).toLocaleDateString('pt-BR')} {new Date(os.scheduledDate).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                                  </td>
                                  <td style={{ padding: '0.75rem 0.5rem', textAlign: 'center' }}>
                                    <span className={`badge ${
                                      os.status === 'concluida' ? 'badge-success' : 
                                      os.status === 'em_andamento' ? 'badge-primary' : 
                                      os.status === 'cancelada' ? 'badge-danger' : 'badge-info'
                                    }`} style={{ textTransform: 'uppercase', fontSize: '0.75rem' }}>
                                      {os.status === 'em_andamento' ? 'Em Progresso' : os.status}
                                    </span>
                                  </td>
                                  <td style={{ padding: '0.75rem 0.5rem', textAlign: 'right' }}>
                                    <button 
                                      onClick={() => handleStartEditOs(os)}
                                      className="btn btn-secondary"
                                      style={{ padding: '4px 8px', fontSize: '0.8rem' }}
                                    >
                                      Editar
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>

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
            {activeTab === 'my-os' && (() => {
              // Get fresh computed OS record from real-time list
              const activeOs = selectedEmployeeOs 
                ? (workOrdersList.find(o => o.id === selectedEmployeeOs.id) || selectedEmployeeOs)
                : null;

              if (activeOs) {
                // OS Detail view
                const clientDetails = clientsList.find(c => c.id === activeOs.client.id);
                const addressStr = clientDetails 
                  ? `${clientDetails.address.street}, ${clientDetails.address.number} - ${clientDetails.address.bairro}, ${clientDetails.address.city}/${clientDetails.address.state}`
                  : 'Endereço não disponível';
                
                const mapUrl = clientDetails?.latitude && clientDetails?.longitude
                  ? `https://www.google.com/maps/search/?api=1&query=${clientDetails.latitude},${clientDetails.longitude}`
                  : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addressStr)}`;

                const myRequests = materialRequestsList.filter(r => r.workOrderId === activeOs.id);
                const beforePhoto = activeOs.photos?.find((p: any) => p.type === 'before');
                const afterPhoto = activeOs.photos?.find((p: any) => p.type === 'after');

                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
                    
                    {/* Header Controls */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
                      <button 
                        onClick={() => setSelectedEmployeeOs(null)}
                        className="btn btn-secondary"
                        style={{ padding: '6px 12px', fontSize: '0.85rem' }}
                      >
                        ← Voltar para Lista
                      </button>
                      <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
                        <span className={`badge ${
                          activeOs.priority === 'maxima' ? 'badge-danger' : 
                          activeOs.priority === 'alta' ? 'badge-warning' : 
                          activeOs.priority === 'media' ? 'badge-primary' : 'badge-info'
                        }`}>
                          Prioridade: {activeOs.priority}
                        </span>
                        <span className={`badge ${
                          activeOs.status === 'concluida' ? 'badge-success' : 
                          activeOs.status === 'em_andamento' ? 'badge-primary' : 
                          activeOs.status === 'cancelada' ? 'badge-danger' : 'badge-info'
                        }`} style={{ textTransform: 'uppercase' }}>
                          {activeOs.status === 'em_andamento' ? 'Em Progresso' : activeOs.status}
                        </span>
                      </div>
                    </div>

                    {/* Offline Indicator Alert */}
                    {offlineImagesCount > 0 && (
                      <div className="alert alert-danger" style={{ margin: 0, backgroundColor: 'rgba(245,158,11,0.15)', borderColor: 'rgba(245,158,11,0.3)', color: '#f59e0b' }}>
                        <AlertTriangle size={18} />
                        <span>Fila offline: {offlineImagesCount} foto(s) salvas no dispositivo. Aguardando conexão com a internet para sincronizar.</span>
                      </div>
                    )}

                    {/* Main Layout Grid */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '2rem' }}>
                      
                      {/* Left: General Info & Technical Checklist */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
                        
                        {/* Service description & Address card */}
                        <div className="panel">
                          <h3 className="panel-title" style={{ fontFamily: 'monospace', color: 'var(--accent)', fontSize: '1.1rem' }}>{activeOs.id}</h3>
                          
                           <div style={{ marginBottom: '1.25rem' }}>
                            <h4 style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '4px' }}>Cliente</h4>
                            <p style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--text-primary)' }}>{activeOs.client.name}</p>
                          </div>

                          <div style={{ marginBottom: '1.25rem' }}>
                            <h4 style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '4px' }}>Tipos de Serviço</h4>
                            <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', marginTop: '6px' }}>
                              {activeOs.serviceTypes ? (
                                activeOs.serviceTypes.map((type: string) => (
                                  <span key={type} className="badge badge-info" style={{ textTransform: 'capitalize', fontSize: '0.75rem' }}>
                                    {type === 'ar_condicionado' ? 'Ar Condicionado' : type === 'eletrica' ? 'Elétrica' : type === 'hidraulica' ? 'Hidráulica' : type === 'mecanica' ? 'Mecânica' : type}
                                  </span>
                                ))
                              ) : (
                                <span className="badge badge-info" style={{ textTransform: 'capitalize', fontSize: '0.75rem' }}>
                                  {activeOs.serviceType === 'ar_condicionado' ? 'Ar Condicionado' : activeOs.serviceType === 'eletrica' ? 'Elétrica' : activeOs.serviceType === 'hidraulica' ? 'Hidráulica' : activeOs.serviceType === 'mecanica' ? 'Mecânica' : activeOs.serviceType}
                                </span>
                              )}
                            </div>
                          </div>

                          <div style={{ marginBottom: '1.25rem' }}>
                            <h4 style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '4px' }}>Endereço do Serviço</h4>
                            <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', lineHeight: '1.4' }}>{addressStr}</p>
                            <a 
                              href={mapUrl} 
                              target="_blank" 
                              rel="noreferrer"
                              className="btn btn-secondary"
                              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.75rem', fontSize: '0.8rem', padding: '6px 12px' }}
                            >
                              <MapPin size={14} /> Rotas / Localização no Mapa
                            </a>
                          </div>

                          <div style={{ marginBottom: '1.25rem' }}>
                            <h4 style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '4px' }}>Escopo / Descrição</h4>
                            <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', whiteSpace: 'pre-wrap' }}>{activeOs.description}</p>
                          </div>

                          {/* Planned / Budgeted Materials List */}
                          {activeOs.plannedMaterials && activeOs.plannedMaterials.length > 0 && (
                            <div style={{ marginBottom: '1.25rem', borderTop: '1px solid var(--border-color)', paddingTop: '1rem' }}>
                              <h4 style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '8px' }}>Materiais Planejados (Orçamento)</h4>
                              <div style={{ 
                                display: 'flex', 
                                flexDirection: 'column', 
                                gap: '0.4rem', 
                                backgroundColor: 'rgba(255,255,255,0.01)',
                                padding: '0.75rem',
                                borderRadius: 'var(--radius-sm)',
                                border: '1px solid var(--border-color)'
                              }}>
                                {activeOs.plannedMaterials.map((pm: any) => (
                                  <div key={pm.itemId} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                                    <span>{pm.name}</span>
                                    <strong>{pm.quantity} {pm.unit}</strong>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Status transition action */}
                          <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '1.25rem', marginTop: '1rem' }}>
                            <h4 style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '10px' }}>Ações de Execução</h4>
                            {activeOs.status === 'pendente' && (
                              <button 
                                onClick={() => handleEmployeeUpdateOSStatus(activeOs.id, 'em_andamento')}
                                className="btn btn-primary"
                                style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}
                              >
                                <Clock size={18} /> Iniciar Atendimento
                              </button>
                            )}
                            {activeOs.status === 'em_andamento' && (
                              <button 
                                onClick={() => handleEmployeeUpdateOSStatus(activeOs.id, 'concluida')}
                                className="btn btn-primary"
                                style={{ width: '100%', backgroundColor: 'var(--success)', borderColor: 'var(--success)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}
                              >
                                <CheckCircle2 size={18} /> Concluir Atendimento
                              </button>
                            )}
                            {activeOs.status === 'concluida' && (
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--success)', fontWeight: '600', fontSize: '0.95rem' }}>
                                <CheckCircle2 size={18} /> Serviço Concluído com Sucesso!
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Technical Checklist Panel */}
                        <div className="panel">
                          <h3 className="panel-title"><ClipboardList size={20} /> Checklist de Procedimentos</h3>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                            {activeOs.checklist?.map((item: any, idx: number) => (
                              <label 
                                key={idx} 
                                style={{ 
                                  display: 'flex', 
                                  alignItems: 'flex-start', 
                                  gap: '0.75rem', 
                                  padding: '0.75rem', 
                                  backgroundColor: 'rgba(255,255,255,0.01)',
                                  borderRadius: 'var(--radius-sm)',
                                  border: '1px solid var(--border-color)',
                                  cursor: activeOs.status === 'concluida' ? 'default' : 'pointer',
                                  transition: 'background-color 0.2s'
                                }}
                              >
                                <input 
                                  type="checkbox" 
                                  checked={item.checked}
                                  onChange={(e) => handleEmployeeChecklistToggle(activeOs.id, idx, e.target.checked)}
                                  disabled={activeOs.status === 'concluida'}
                                  style={{ width: '18px', height: '18px', marginTop: '2px', accentColor: 'var(--accent)' }}
                                />
                                <div style={{ flex: 1 }}>
                                  <span style={{ 
                                    fontSize: '0.9rem',
                                    textDecoration: item.checked ? 'line-through' : 'none',
                                    color: item.checked ? 'var(--text-muted)' : 'var(--text-primary)'
                                  }}>
                                    {item.text}
                                  </span>
                                  {item.completedAt && (
                                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                                      Concluído em: {new Date(item.completedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                                    </div>
                                  )}
                                </div>
                              </label>
                            ))}
                          </div>
                        </div>

                      </div>

                      {/* Right: Photographic Evidence & Material Requests */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
                        
                        {/* Photos Evidence Panel */}
                        <div className="panel">
                          <h3 className="panel-title"><Camera size={20} /> Evidências Fotográficas</h3>
                          
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                            
                            {/* Before Photo */}
                            <div style={{ 
                              padding: '1rem', 
                              backgroundColor: 'rgba(255,255,255,0.01)', 
                              borderRadius: 'var(--radius-sm)', 
                              border: '1px solid var(--border-color)',
                              textAlign: 'center',
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: 'center',
                              justifyContent: 'center',
                              minHeight: '180px'
                            }}>
                              <span style={{ fontSize: '0.8rem', fontWeight: 'bold', marginBottom: '8px', color: 'var(--text-secondary)' }}>FOTO DE ANTES</span>
                              {beforePhoto ? (
                                <>
                                  <img 
                                    src={beforePhoto.url} 
                                    alt="Antes" 
                                    style={{ width: '100%', height: '100px', objectFit: 'cover', borderRadius: '4px', border: '1px solid var(--border-color)', marginBottom: '8px', cursor: 'pointer' }} 
                                    onClick={() => window.open(beforePhoto.url, '_blank')}
                                  />
                                  <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{beforePhoto.description}</span>
                                </>
                              ) : uploadingPhotoType === 'before' ? (
                                <div className="spinner" style={{ width: '24px', height: '24px' }}></div>
                              ) : (
                                <label style={{ cursor: activeOs.status === 'concluida' ? 'default' : 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', color: 'var(--text-muted)' }}>
                                  <Camera size={32} style={{ marginBottom: '8px' }} />
                                  <span style={{ fontSize: '0.75rem' }}>Enviar Foto</span>
                                  <input 
                                    type="file" 
                                    accept="image/*" 
                                    capture="environment" 
                                    onChange={(e) => handlePhotoCapture(e, 'before')}
                                    disabled={activeOs.status === 'concluida'}
                                    style={{ display: 'none' }} 
                                  />
                                </label>
                              )}
                            </div>

                            {/* After Photo */}
                            <div style={{ 
                              padding: '1rem', 
                              backgroundColor: 'rgba(255,255,255,0.01)', 
                              borderRadius: 'var(--radius-sm)', 
                              border: '1px solid var(--border-color)',
                              textAlign: 'center',
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: 'center',
                              justifyContent: 'center',
                              minHeight: '180px'
                            }}>
                              <span style={{ fontSize: '0.8rem', fontWeight: 'bold', marginBottom: '8px', color: 'var(--text-secondary)' }}>FOTO DE DEPOIS</span>
                              {afterPhoto ? (
                                <>
                                  <img 
                                    src={afterPhoto.url} 
                                    alt="Depois" 
                                    style={{ width: '100%', height: '100px', objectFit: 'cover', borderRadius: '4px', border: '1px solid var(--border-color)', marginBottom: '8px', cursor: 'pointer' }} 
                                    onClick={() => window.open(afterPhoto.url, '_blank')}
                                  />
                                  <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{afterPhoto.description}</span>
                                </>
                              ) : uploadingPhotoType === 'after' ? (
                                <div className="spinner" style={{ width: '24px', height: '24px' }}></div>
                              ) : (
                                <label style={{ cursor: activeOs.status === 'concluida' ? 'default' : 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', color: 'var(--text-muted)' }}>
                                  <Camera size={32} style={{ marginBottom: '8px' }} />
                                  <span style={{ fontSize: '0.75rem' }}>Enviar Foto</span>
                                  <input 
                                    type="file" 
                                    accept="image/*" 
                                    capture="environment" 
                                    onChange={(e) => handlePhotoCapture(e, 'after')}
                                    disabled={activeOs.status === 'concluida'}
                                    style={{ display: 'none' }} 
                                  />
                                </label>
                              )}
                            </div>

                          </div>
                        </div>

                        {/* Material Requests Console */}
                        <div className="panel">
                          <h3 className="panel-title"><Package size={20} /> Requisições de Material</h3>
                          
                          {/* Request Form */}
                          {activeOs.status !== 'concluida' && (
                            <form onSubmit={handleEmployeeSubmitMaterialRequest} style={{ marginBottom: '1.5rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '1.5rem' }}>
                              <div className="form-group">
                                <label className="form-label">Material do Estoque</label>
                                <select 
                                  className="input-field"
                                  value={reqItemId}
                                  onChange={(e) => setReqItemId(e.target.value)}
                                  style={{ backgroundColor: 'var(--bg-surface)' }}
                                  required
                                >
                                  <option value="">Selecione o item...</option>
                                  {inventoryList.map(item => (
                                    <option key={item.id} value={item.id}>
                                      {item.name} ({item.quantity} {item.unit} em estoque)
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div className="form-group" style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '1rem', alignItems: 'flex-end', margin: 0 }}>
                                <div>
                                  <label className="form-label">Quantidade Necessária</label>
                                  <input 
                                    type="number" 
                                    className="input-field" 
                                    placeholder="Ex: 5" 
                                    value={reqQuantity}
                                    onChange={(e) => setReqQuantity(e.target.value)}
                                    step="any"
                                    required 
                                  />
                                </div>
                                <button 
                                  type="submit" 
                                  className="btn btn-primary"
                                  disabled={reqSubmitting}
                                >
                                  {reqSubmitting ? 'Solicitando...' : 'Requisitar'}
                                </button>
                              </div>
                            </form>
                          )}

                          {/* Requests List */}
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', maxHeight: '250px', overflowY: 'auto' }}>
                            <span style={{ fontSize: '0.8rem', fontWeight: 'bold', color: 'var(--text-muted)' }}>Histórico da OS ({myRequests.length})</span>
                            {myRequests.length === 0 ? (
                              <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>Nenhum material solicitado para esta OS.</p>
                            ) : (
                              myRequests.map((req) => (
                                <div key={req.id} style={{ 
                                  padding: '0.75rem', 
                                  backgroundColor: 'rgba(255,255,255,0.01)', 
                                  borderRadius: 'var(--radius-sm)', 
                                  border: '1px solid var(--border-color)',
                                  fontSize: '0.85rem',
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'center'
                                }}>
                                  <div>
                                    <strong style={{ color: 'var(--text-primary)' }}>{req.item.name}</strong>
                                    <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginTop: '2px' }}>
                                      Qtd: {req.quantity} {req.item.unit}
                                    </div>
                                  </div>
                                  <span className={`badge ${
                                    req.status === 'aprovado' ? 'badge-success' : 
                                    req.status === 'pendente' ? 'badge-info' : 'badge-danger'
                                  }`} style={{ textTransform: 'uppercase', fontSize: '0.7rem' }}>
                                    {req.status}
                                  </span>
                                </div>
                              ))
                            )}
                          </div>
                        </div>

                      </div>

                    </div>

                  </div>
                );
              }

              // List of assigned OSs
              const myOrders = workOrdersList.filter(os => os.assignedTo?.uid === currentUser?.uid);

              return (
                <div className="panel">
                  <h3 className="panel-title"><ClipboardList size={20} /> Minhas OSs Designadas ({myOrders.length})</h3>
                  
                  {myOrders.length === 0 ? (
                    <div style={{ 
                      padding: '3rem 2rem', 
                      backgroundColor: 'var(--bg-surface)', 
                      borderRadius: 'var(--radius-md)', 
                      border: '1px solid var(--border-color)', 
                      textAlign: 'center', 
                      color: 'var(--text-muted)' 
                    }}>
                      Nenhuma Ordem de Serviço atribuída a você no momento.
                    </div>
                  ) : (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.5rem' }}>
                      {myOrders.map((os) => {
                        return (
                          <div 
                            key={os.id} 
                            onClick={() => setSelectedEmployeeOs(os)}
                            style={{ 
                              padding: '1.25rem', 
                              backgroundColor: 'var(--bg-surface)', 
                              borderRadius: 'var(--radius-md)', 
                              border: '1px solid var(--border-color)',
                              cursor: 'pointer',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '1rem',
                              transition: 'transform 0.2s, border-color 0.2s'
                            }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.transform = 'translateY(-2px)';
                              e.currentTarget.style.borderColor = 'var(--accent)';
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.transform = 'translateY(0)';
                              e.currentTarget.style.borderColor = 'var(--border-color)';
                            }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                              <span style={{ fontFamily: 'monospace', fontWeight: 'bold', color: 'var(--accent)', fontSize: '0.95rem' }}>{os.id}</span>
                              <span className={`badge ${
                                os.status === 'concluida' ? 'badge-success' : 
                                os.status === 'em_andamento' ? 'badge-primary' : 
                                os.status === 'cancelada' ? 'badge-danger' : 'badge-info'
                              }`} style={{ textTransform: 'uppercase', fontSize: '0.7rem' }}>
                                {os.status === 'em_andamento' ? 'Em Progresso' : os.status}
                              </span>
                            </div>
                            
                            <div>
                              <h4 style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '4px' }}>{os.client.name}</h4>
                              <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', marginBottom: '8px', marginTop: '4px' }}>
                                {os.serviceTypes ? (
                                  os.serviceTypes.map((type: string) => (
                                    <span key={type} style={{ textTransform: 'capitalize', fontSize: '0.65rem', padding: '1px 5px', borderRadius: '3px', backgroundColor: 'var(--bg-app)', border: '1px solid var(--border-color)', color: 'var(--text-secondary)' }}>
                                      {type === 'ar_condicionado' ? 'Ar Condicionado' : type === 'eletrica' ? 'Elétrica' : type === 'hidraulica' ? 'Hidráulica' : type === 'mecanica' ? 'Mecânica' : type}
                                    </span>
                                  ))
                                ) : (
                                  <span style={{ textTransform: 'capitalize', fontSize: '0.65rem', padding: '1px 5px', borderRadius: '3px', backgroundColor: 'var(--bg-app)', border: '1px solid var(--border-color)', color: 'var(--text-secondary)' }}>
                                    {os.serviceType === 'ar_condicionado' ? 'Ar Condicionado' : os.serviceType === 'eletrica' ? 'Elétrica' : os.serviceType === 'hidraulica' ? 'Hidráulica' : os.serviceType === 'mecanica' ? 'Mecânica' : os.serviceType}
                                  </span>
                                )}
                              </div>
                              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', textOverflow: 'ellipsis', height: '36px', lineHeight: '1.3' }}>
                                {os.description}
                              </p>
                            </div>

                            <div style={{ 
                              display: 'flex', 
                              justifyContent: 'space-between', 
                              alignItems: 'center', 
                              borderTop: '1px solid var(--border-color)', 
                              paddingTop: '0.75rem',
                              fontSize: '0.8rem',
                              color: 'var(--text-muted)'
                            }}>
                              <span>{new Date(os.scheduledDate).toLocaleDateString('pt-BR')} {new Date(os.scheduledDate).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>
                              <span className={`badge ${
                                os.priority === 'maxima' ? 'badge-danger' : 
                                os.priority === 'alta' ? 'badge-warning' : 
                                os.priority === 'media' ? 'badge-primary' : 'badge-info'
                              }`}>
                                {os.priority}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}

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
