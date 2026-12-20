"use client"
import React, { useState, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import { 
  Users, 
  Search, 
  Filter, 
  Phone, 
  Mail, 
  MapPin,
  Droplet,
  Calendar,
  Heart,
  User,
  MessageCircle,
  Clock,
  CheckCircle,
  XCircle,
  AlertCircle,
  RefreshCw,
  Navigation,
  AlertTriangle,
  Shield
} from 'lucide-react';
import ProtectedRoute from '@/components/ProtectedRoute';

const ViewDonors = () => {
  const { data: session } = useSession();
  const [donors, setDonors] = useState([]);
  const [filteredDonors, setFilteredDonors] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [bloodTypeFilter, setBloodTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [maxDistance, setMaxDistance] = useState(50);
  const [criticalOnly, setCriticalOnly] = useState(false);
  const [apheresisOnly, setApheresisOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [contactRequests, setContactRequests] = useState({});
  const [showContactModal, setShowContactModal] = useState(false);
  const [selectedDonor, setSelectedDonor] = useState(null);
  const [contactForm, setContactForm] = useState({
    urgencyLevel: 'Medium',
    message: ''
  });
  const [showDonationModal, setShowDonationModal] = useState(false);
  const [donationTarget, setDonationTarget] = useState(null); // { donor, contactRequestId? }
  const [donationForm, setDonationForm] = useState({
    unitsDonated: 1,
    component: 'whole_blood',
    plateletCount: '',
    hemoglobin: '',
    medsCheckPassed: true,
    addToInventory: false,
    expiryDate: ''
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [bloodBankLocation, setBloodBankLocation] = useState(null);

  const bloodTypes = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
  const statusOptions = ['Active', 'Inactive'];

  useEffect(() => {
    fetchDonors();
    fetchContactRequests();
  }, [maxDistance, criticalOnly, apheresisOnly]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    // Filter donors based on search term, blood type, and status
    let filtered = donors;

    if (searchTerm) {
      filtered = filtered.filter(donor => 
        donor.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        donor.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
        donor.mobile_number.includes(searchTerm) ||
        donor.address.toLowerCase().includes(searchTerm.toLowerCase())
      );
    }

    if (bloodTypeFilter) {
      filtered = filtered.filter(donor => donor.blood_type === bloodTypeFilter);
    }

    if (statusFilter) {
      filtered = filtered.filter(donor => donor.status === statusFilter);
    }

    setFilteredDonors(filtered);
  }, [searchTerm, bloodTypeFilter, statusFilter, donors]);

  const fetchDonors = async () => {
    try {
      setError(null);
      const params = new URLSearchParams({
        maxDistance: maxDistance.toString(),
        criticalOnly: criticalOnly.toString(),
        apheresisOnly: apheresisOnly.toString()
      });
      
      const response = await fetch(`/api/donors?${params}`);
      
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      
      const data = await response.json();
      
      if (data.success) {
        setDonors(data.donors);
        setFilteredDonors(data.donors);
        setBloodBankLocation(data.bloodBankLocation);
      } else {
        throw new Error(data.error || 'Failed to fetch donors');
      }
    } catch (error) {
      console.error('Error fetching donors:', error);
      setError(error.message);
      setDonors([]);
      setFilteredDonors([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const refreshDonors = async () => {
    setRefreshing(true);
    await fetchDonors();
  };

  const fetchContactRequests = async () => {
    try {
      const response = await fetch('/api/donor-contact-request');
      if (response.ok) {
        const data = await response.json();
        const requestMap = {};
        // API returns requests sorted newest-first; keep the most recent request per donor
        data.requests?.forEach(req => {
          const donorKey = req.donorId?._id || req.donorId;
          if (donorKey && !requestMap[donorKey]) {
            requestMap[donorKey] = req;
          }
        });
        setContactRequests(requestMap);
      }
    } catch (error) {
      console.error('Error fetching contact requests:', error);
    }
  };

  const openDonationModal = (donor, contactRequest = null) => {
    const defaultExpiry = new Date(Date.now() + 35 * 24 * 60 * 60 * 1000)
      .toISOString()
      .split('T')[0];
    setDonationTarget({ donor, contactRequest });
    setDonationForm({
      unitsDonated: 1,
      addToInventory: false,
      expiryDate: defaultExpiry
    });
    setShowDonationModal(true);
  };

  const submitRecordDonation = async () => {
    if (!donationTarget?.donor) return;
    if (donationForm.addToInventory && !donationForm.expiryDate) {
      alert('Please select an expiry date to add the unit to inventory.');
      return;
    }

    setSubmitting(true);
    try {
      const { donor, contactRequest } = donationTarget;
      let response;

      if (contactRequest?._id) {
        response = await fetch('/api/donor-contact-request/complete', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            requestId: contactRequest._id,
            outcome: 'completed',
            unitsDonated: Number(donationForm.unitsDonated) || 1,
            addToInventory: donationForm.addToInventory,
            expiryDate: donationForm.addToInventory ? donationForm.expiryDate : null
          })
        });
      } else {
        response = await fetch('/api/donations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            donor_id: donor.user_id || donor._id,
            blood_type: donor.blood_type,
            units_donated: Number(donationForm.unitsDonated) || 1,
            component: donationForm.component || 'whole_blood',
            platelet_count_pre_check: donationForm.component === 'sdp' && donationForm.plateletCount !== '' ? Number(donationForm.plateletCount) : null,
            hemoglobin_pre_check: donationForm.component === 'sdp' && donationForm.hemoglobin !== '' ? Number(donationForm.hemoglobin) : null,
            medication_check_passed: donationForm.component === 'sdp' ? Boolean(donationForm.medsCheckPassed) : null,
            add_to_inventory: donationForm.addToInventory,
            expiry_date: donationForm.addToInventory ? donationForm.expiryDate : null
          })
        });
      }

      const data = await response.json();
      if (!response.ok) {
        alert(data.error || 'Failed to record donation');
        return;
      }

      alert(
        data.message ||
          'Donation recorded! Thank-you email scheduled for 10 minutes from now.'
      );
      setShowDonationModal(false);
      setDonationTarget(null);
      await Promise.all([fetchDonors(), fetchContactRequests()]);
    } catch (err) {
      console.error('Error recording donation:', err);
      alert('Error recording donation');
    } finally {
      setSubmitting(false);
    }
  };

  const toggleApheresisReady = async (donor) => {
    try {
      const response = await fetch('/api/donors', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          donorId: donor._id,
          apheresis_ready: !donor.apheresis_ready
        })
      });
      const data = await response.json();
      if (!response.ok) {
        alert(data.error || 'Failed to update apheresis status');
        return;
      }
      await fetchDonors();
    } catch (err) {
      console.error('Error toggling apheresis ready:', err);
      alert('Failed to update apheresis status');
    }
  };

  const markRequestNoShow = async (contactRequestId) => {
    if (!contactRequestId) return;
    if (!confirm('Mark this donor request as No Show?')) return;
    setSubmitting(true);
    try {
      const response = await fetch('/api/donor-contact-request/complete', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId: contactRequestId, outcome: 'no_show' })
      });
      const data = await response.json();
      if (!response.ok) {
        alert(data.error || 'Failed to mark no show');
        return;
      }
      await fetchContactRequests();
    } catch (err) {
      console.error('Error marking no show:', err);
      alert('Error marking no show');
    } finally {
      setSubmitting(false);
    }
  };

  const handleContactDonor = (donor) => {
    setSelectedDonor(donor);
    setShowContactModal(true);
    setContactForm({
      urgencyLevel: 'Medium',
      message: ''
    });
  };

  const submitContactRequest = async () => {
    if (!selectedDonor) return;

    setSubmitting(true);
    try {
      const response = await fetch('/api/donor-contact-request', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          donorId: selectedDonor._id,
          bloodType: selectedDonor.blood_type,
          urgencyLevel: contactForm.urgencyLevel,
          message: contactForm.message
        })
      });

      if (response.ok) {
        alert('Contact request sent successfully!');
        setShowContactModal(false);
        fetchContactRequests(); // Refresh request statuses
      } else {
        const errorData = await response.json();
        alert(errorData.error || 'Failed to send contact request');
      }
    } catch (error) {
      console.error('Error sending contact request:', error);
      alert('Error sending contact request');
    } finally {
      setSubmitting(false);
    }
  };

  const getRequestStatus = (donorId) => {
    const request = contactRequests[donorId];
    if (!request) return null;

    const statusConfig = {
      pending: { icon: Clock, color: 'text-yellow-600 bg-yellow-100', text: 'Pending' },
      accepted: { icon: CheckCircle, color: 'text-green-600 bg-green-100', text: 'Accepted' },
      completed: { icon: CheckCircle, color: 'text-emerald-700 bg-emerald-100', text: 'Donated' },
      no_show: { icon: XCircle, color: 'text-orange-700 bg-orange-100', text: 'No Show' },
      rejected: { icon: XCircle, color: 'text-red-600 bg-red-100', text: 'Rejected' },
      expired: { icon: AlertCircle, color: 'text-gray-600 bg-gray-100', text: 'Expired' }
    };

    return {
      ...(statusConfig[request.status] || statusConfig.pending),
      rawStatus: request.status,
      request
    };
  };

  const formatEligibleDate = (date) =>
    date ? new Date(date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '';

  // Driven by the server-computed cooldown (90 days male / 120 days female & other)
  const getDonationStatus = (donor) => {
    if (donor.in_cooldown) {
      return { status: 'In recovery', color: 'text-orange-700 bg-orange-100' };
    }
    if (!donor.has_donated_before) {
      return { status: 'New donor', color: 'text-blue-600 bg-blue-100' };
    }
    return { status: 'Eligible', color: 'text-green-600 bg-green-100' };
  };

  const getDistanceColor = (distance) => {
    if (distance <= 10) return 'text-green-600';
    if (distance <= 25) return 'text-yellow-600';
    if (distance <= 40) return 'text-orange-600';
    return 'text-red-600';
  };

  if (loading) {
    return (
      <ProtectedRoute allowedRoles={['bloodbank_admin']}>
        <div className="min-h-screen bg-[var(--background)] flex items-center justify-center">
          <div className="text-center">
            <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-[#ef4444] mx-auto"></div>
            <p className="mt-4 text-[var(--text-secondary)]">Loading donors...</p>
          </div>
        </div>
      </ProtectedRoute>
    );
  }

  if (error) {
    return (
      <ProtectedRoute allowedRoles={['bloodbank_admin']}>
        <div className="min-h-screen bg-[var(--background)] flex items-center justify-center">
          <div className="text-center">
            <AlertCircle className="h-24 w-24 text-red-500 mx-auto mb-4" />
            <h3 className="text-xl font-semibold text-[var(--text-primary)] mb-2">Error Loading Donors</h3>
            <p className="text-[var(--text-secondary)] mb-4">{error}</p>
            <button
              onClick={fetchDonors}
              className="bg-[#ef4444] text-white px-4 py-2 rounded-lg hover:bg-[#ef4444]/90 transition-colors"
            >
              Try Again
            </button>
          </div>
        </div>
      </ProtectedRoute>
    );
  }

  return (
    <ProtectedRoute allowedRoles={['bloodbank_admin']}>
      <div className="min-h-screen bg-[var(--background)] py-8">
        <div className="container mx-auto px-4 max-w-7xl">
          {/* Header */}
          <div className="flex items-center justify-between mb-8">
            <div>
              <div className="flex items-center space-x-2 mb-2">
                <Users className="h-8 w-8 text-[#ef4444]" />
                <h1 className="text-3xl font-bold text-[var(--text-primary)]">Donor Management</h1>
              </div>
              <p className="text-[var(--text-secondary)]">
                View and manage donor records within {maxDistance}km
                {bloodBankLocation && (
                  <span className="ml-2 text-sm">
                    📍 {bloodBankLocation.name}
                  </span>
                )}
              </p>
            </div>
            
            <button
              onClick={refreshDonors}
              disabled={refreshing}
              className="flex items-center space-x-2 bg-[#ef4444] text-white px-4 py-2 rounded-lg hover:bg-[#ef4444]/90 transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>

          {/* Stats Overview */}
          <div className="grid grid-cols-1 md:grid-cols-5 gap-6 mb-8">
            <div className="bg-[var(--card-background)] p-6 rounded-lg border border-[var(--border-color)]">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-[var(--text-secondary)]">Total Donors</p>
                  <p className="text-2xl font-bold text-[var(--text-primary)]">{donors.length}</p>
                </div>
                <Users className="h-8 w-8 text-[#ef4444]" />
              </div>
            </div>
            
            <div className="bg-[var(--card-background)] p-6 rounded-lg border border-[var(--border-color)]">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-[var(--text-secondary)]">Critical Ready</p>
                  <p className="text-2xl font-bold text-red-600">
                    {donors.filter(d => d.is_critical_ready).length}
                  </p>
                </div>
                <Shield className="h-8 w-8 text-red-600" />
              </div>
            </div>
            
            <div className="bg-[var(--card-background)] p-6 rounded-lg border border-[var(--border-color)]">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-[var(--text-secondary)]">Active Donors</p>
                  <p className="text-2xl font-bold text-green-600">
                    {donors.filter(d => d.status === 'Active').length}
                  </p>
                </div>
                <Heart className="h-8 w-8 text-green-600" />
              </div>
            </div>
            
            <div className="bg-[var(--card-background)] p-6 rounded-lg border border-[var(--border-color)]">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-[var(--text-secondary)]">Avg Distance</p>
                  <p className="text-2xl font-bold text-[var(--text-primary)]">
                    {donors.length > 0 
                      ? Math.round((donors.reduce((sum, d) => sum + d.distance, 0) / donors.length) * 10) / 10
                      : 0
                    }km
                  </p>
                </div>
                <Navigation className="h-8 w-8 text-blue-600" />
              </div>
            </div>
            
            <div className="bg-[var(--card-background)] p-6 rounded-lg border border-[var(--border-color)]">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-[var(--text-secondary)]">Total Donations</p>
                  <p className="text-2xl font-bold text-[var(--text-primary)]">
                    {donors.reduce((sum, donor) => sum + (donor.total_donations || 0), 0)}
                  </p>
                </div>
                <Droplet className="h-8 w-8 text-[#ef4444]" />
              </div>
            </div>
          </div>

          {/* Filters */}
          <div className="bg-[var(--card-background)] p-6 rounded-lg border border-[var(--border-color)] mb-6">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
              <div className="lg:col-span-2">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-5 w-5 text-[var(--text-secondary)]" />
                  <input
                    type="text"
                    placeholder="Search by name, email, phone, or address..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full pl-10 pr-4 py-2 border border-[var(--border-color)] rounded-lg bg-[var(--background)] text-[var(--text-primary)] focus:ring-2 focus:ring-[#ef4444] focus:border-transparent"
                  />
                </div>
              </div>
              
              <div>
                <select
                  value={bloodTypeFilter}
                  onChange={(e) => setBloodTypeFilter(e.target.value)}
                  className="w-full p-2 border border-[var(--border-color)] rounded-lg bg-[var(--background)] text-[var(--text-primary)] focus:ring-2 focus:ring-[#ef4444] focus:border-transparent"
                >
                  <option value="">All Blood Types</option>
                  {bloodTypes.map(type => (
                    <option key={type} value={type}>{type}</option>
                  ))}
                </select>
              </div>

              <div>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="w-full p-2 border border-[var(--border-color)] rounded-lg bg-[var(--background)] text-[var(--text-primary)] focus:ring-2 focus:ring-[#ef4444] focus:border-transparent"
                >
                  <option value="">All Status</option>
                  {statusOptions.map(status => (
                    <option key={status} value={status}>{status}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium text-[var(--text-primary)] mb-2">
                  Max Distance: {maxDistance}km
                </label>
                <input
                  type="range"
                  min="5"
                  max="100"
                  step="5"
                  value={maxDistance}
                  onChange={(e) => setMaxDistance(parseInt(e.target.value))}
                  className="w-full"
                />
                <div className="flex justify-between text-xs text-[var(--text-secondary)] mt-1">
                  <span>5km</span>
                  <span>100km</span>
                </div>
              </div>

              <div className="flex flex-col justify-center space-y-2">
                <label className="flex items-center space-x-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={criticalOnly}
                    onChange={(e) => setCriticalOnly(e.target.checked)}
                    className="rounded border-[var(--border-color)] text-[#ef4444] focus:ring-[#ef4444]"
                  />
                  <span className="text-sm font-medium text-[var(--text-primary)]">
                    Critical Ready Only
                  </span>
                  <Shield className="h-4 w-4 text-red-600" />
                </label>
                <label className="flex items-center space-x-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={apheresisOnly}
                    onChange={(e) => setApheresisOnly(e.target.checked)}
                    className="rounded border-[var(--border-color)] text-amber-600 focus:ring-amber-500"
                  />
                  <span className="text-sm font-medium text-[var(--text-primary)]">
                    Apheresis-Ready Only (SDP)
                  </span>
                </label>
              </div>
            </div>
          </div>

          {/* Donors Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredDonors.map(donor => {
              const donationStatus = getDonationStatus(donor);
              const requestStatus = getRequestStatus(donor._id);
              const distanceColor = getDistanceColor(donor.distance);
              
              return (
                <div key={donor._id} className="bg-[var(--card-background)] p-6 rounded-lg border border-[var(--border-color)] hover:shadow-lg transition-shadow">
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex items-center space-x-3">
                      <div className="w-12 h-12 bg-[#ef4444]/10 rounded-full flex items-center justify-center">
                        <User className="h-6 w-6 text-[#ef4444]" />
                      </div>
                      <div>
                        <div className="flex items-center space-x-2">
                          <h3 className="text-lg font-semibold text-[var(--text-primary)]">{donor.name}</h3>
                          {donor.is_critical_ready && (
                            <Shield className="h-4 w-4 text-red-600" title="Critical Ready" />
                          )}
                        </div>
                        <div className="flex items-center space-x-2">
                          <Droplet className="h-4 w-4 text-[#ef4444]" />
                          <span className="text-lg font-bold text-[#ef4444]">{donor.blood_type}</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-col space-y-1">
                      <span className={`px-2 py-1 rounded-full text-xs font-medium ${donationStatus.color}`}>
                        {donationStatus.status}
                      </span>
                      <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                        donor.status === 'Active' ? 'text-green-600 bg-green-100' : 'text-gray-600 bg-gray-100'
                      }`}>
                        {donor.status}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-3">
                    {/* <div className="flex items-center space-x-2 text-sm text-[var(--text-secondary)]">
                      <Navigation className="h-4 w-4" />
                      <span className={`font-semibold ${distanceColor}`}>
                        {donor.distance}km away
                      </span>
                    </div> */}

                    <div className="flex items-center space-x-2 text-sm text-[var(--text-secondary)]">
                      <Mail className="h-4 w-4" />
                      <span className="truncate">{donor.email}</span>
                    </div>
                    
                    <div className="flex items-center space-x-2 text-sm text-[var(--text-secondary)]">
                      <Phone className="h-4 w-4" />
                      <span>{donor.mobile_number}</span>
                    </div>
                    
                    {/* <div className="flex items-center space-x-2 text-sm text-[var(--text-secondary)]">
                      <MapPin className="h-4 w-4" />
                      <span className="truncate">{donor.address}</span>
                    </div> */}
                    
                    <div className="flex items-center space-x-2 text-sm text-[var(--text-secondary)]">
                      <Calendar className="h-4 w-4" />
                      <span>
                        Last donation:{' '}
                        {donor.has_donated_before
                          ? new Date(donor.last_donation_date).toLocaleString()
                          : 'No donations yet'}
                      </span>
                    </div>
                    {donor.in_cooldown && (
                      <div className="text-xs text-orange-700 bg-orange-50 border border-orange-200 rounded-lg px-3 py-2">
                        Recovery period ({donor.eligibility_days} days): eligible again on{' '}
                        <strong>{formatEligibleDate(donor.eligible_at)}</strong> ({donor.cooldown_days_remaining} day(s) left)
                      </div>
                    )}
                  </div>

                  <div className="mt-4 pt-4 border-t border-[var(--border-color)]">
                    <div className="flex justify-between items-center">
                      <div className="text-sm">
                        <span className="text-[var(--text-secondary)]">Total donations: </span>
                        <span className="font-semibold text-[var(--text-primary)]">{donor.total_donations || 0}</span>
                      </div>
                      <div className="text-sm">
                        <span className="text-[var(--text-secondary)]">Age: </span>
                        <span className="font-semibold text-[var(--text-primary)]">{donor.age || 'N/A'}</span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 space-y-2">
                    {requestStatus && (requestStatus.rawStatus === 'pending' || requestStatus.rawStatus === 'accepted') ? (
                      <>
                        <div className={`flex items-center justify-center space-x-2 py-2 px-4 rounded-lg ${requestStatus.color}`}>
                          <requestStatus.icon className="h-4 w-4" />
                          <span className="text-sm font-medium">{requestStatus.text}</span>
                        </div>
                        {requestStatus.rawStatus === 'accepted' && (
                          <div className="flex gap-2">
                            <button
                              onClick={() => openDonationModal(donor, requestStatus.request)}
                              disabled={submitting || donor.in_cooldown}
                              title={donor.in_cooldown ? `Donor in recovery until ${formatEligibleDate(donor.eligible_at)}` : undefined}
                              className="flex-1 bg-green-600 text-white py-2 px-3 rounded-lg hover:bg-green-700 transition-colors text-xs font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                              Mark Donated
                            </button>
                            <button
                              onClick={() => markRequestNoShow(requestStatus.request._id)}
                              disabled={submitting}
                              className="bg-orange-100 text-orange-700 py-2 px-3 rounded-lg hover:bg-orange-200 transition-colors text-xs font-medium disabled:opacity-50"
                            >
                              No Show
                            </button>
                          </div>
                        )}
                      </>
                    ) : (
                      <>
                        {requestStatus && (
                          <div className={`flex items-center justify-center space-x-2 py-1.5 px-3 rounded-lg ${requestStatus.color}`}>
                            <requestStatus.icon className="h-3.5 w-3.5" />
                            <span className="text-xs font-medium">
                              Last request: {requestStatus.text}
                              {requestStatus.request?.completedAt
                                ? ` (${new Date(requestStatus.request.completedAt).toLocaleString()})`
                                : ''}
                            </span>
                          </div>
                        )}
                        <div className="flex gap-2">
                          <button
                            onClick={() => handleContactDonor(donor)}
                            disabled={donor.status !== 'Active' || donor.in_cooldown}
                            title={donor.in_cooldown ? `Donor in recovery until ${formatEligibleDate(donor.eligible_at)}` : undefined}
                            className="flex-1 bg-[#ef4444] text-white py-2 px-3 rounded-lg hover:bg-[#ef4444]/90 transition-colors text-sm flex items-center justify-center space-x-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            <MessageCircle className="h-4 w-4" />
                            <span>Contact Donor</span>
                          </button>
                          <button
                            onClick={() => openDonationModal(donor, null)}
                            disabled={submitting || donor.in_cooldown}
                            className="bg-green-600 text-white py-2 px-3 rounded-lg hover:bg-green-700 transition-colors text-xs font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                            title={donor.in_cooldown ? `Donor in recovery until ${formatEligibleDate(donor.eligible_at)}` : 'Record a walk-in donation'}
                          >
                            Record Walk-in
                          </button>
                        </div>
                      </>
                    )}
                    <button
                      onClick={() => toggleApheresisReady(donor)}
                      className={`w-full py-1.5 px-3 rounded-lg text-xs font-medium border transition-colors ${
                        donor.apheresis_ready
                          ? 'bg-amber-100 text-amber-800 border-amber-300 hover:bg-amber-200'
                          : 'bg-[var(--background)] text-[var(--text-secondary)] border-[var(--border-color)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {donor.apheresis_ready ? 'Apheresis-Ready ✓ (Click to remove)' : 'Mark Apheresis-Ready (Screened)'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {filteredDonors.length === 0 && !loading && (
            <div className="text-center py-12">
              <Users className="h-24 w-24 text-[var(--text-secondary)] mx-auto mb-4" />
              <h3 className="text-xl font-semibold text-[var(--text-primary)] mb-2">No donors found</h3>
              <p className="text-[var(--text-secondary)]">
                {searchTerm || bloodTypeFilter || statusFilter
                  ? "Try adjusting your search criteria" 
                  : criticalOnly 
                    ? `No critical-ready donors found within ${maxDistance}km`
                    : `No donors found within ${maxDistance}km`
                }
              </p>
              {(searchTerm || bloodTypeFilter || statusFilter) && (
                <button
                  onClick={() => {
                    setSearchTerm('');
                    setBloodTypeFilter('');
                    setStatusFilter('');
                  }}
                  className="mt-4 text-[#ef4444] hover:underline"
                >
                  Clear filters
                </button>
              )}
            </div>
          )}
        </div>

        {/* Contact Modal */}
        {showContactModal && selectedDonor && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
            <div className="bg-[var(--card-background)] rounded-lg p-6 w-full max-w-md">
              <h3 className="text-xl font-bold text-[var(--text-primary)] mb-4">
                Contact {selectedDonor.name}
                {selectedDonor.is_critical_ready && (
                  <span className="ml-2 text-red-600">
                    <Shield className="inline h-4 w-4" />
                  </span>
                )}
              </h3>
              
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-[var(--text-primary)] mb-2">
                    Urgency Level
                  </label>
                  <select
                    value={contactForm.urgencyLevel}
                    onChange={(e) => setContactForm({...contactForm, urgencyLevel: e.target.value})}
                    className="w-full p-2 border border-[var(--border-color)] rounded-lg bg-[var(--background)] text-[var(--text-primary)]"
                  >
                    <option value="Low">Low</option>
                    <option value="Medium">Medium</option>
                    <option value="High">High</option>
                    <option value="Critical">Critical</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-[var(--text-primary)] mb-2">
                    Message (Optional)
                  </label>
                  <textarea
                    value={contactForm.message}
                    onChange={(e) => setContactForm({...contactForm, message: e.target.value})}
                    placeholder="Add a message to the donor..."
                    rows={3}
                    maxLength={500}
                    className="w-full p-2 border border-[var(--border-color)] rounded-lg bg-[var(--background)] text-[var(--text-primary)]"
                  />
                  <p className="text-xs text-[var(--text-secondary)] mt-1">
                    {contactForm.message.length}/500 characters
                  </p>
                </div>

                <div className="bg-[var(--background)] p-3 rounded-lg">
                  <p className="text-sm text-[var(--text-secondary)]">
                    Blood Type: <span className="font-semibold text-[#ef4444]">{selectedDonor.blood_type}</span>
                  </p>
                  <p className="text-sm text-[var(--text-secondary)]">
                    Distance: <span className={`font-semibold ${getDistanceColor(selectedDonor.distance)}`}>
                      {selectedDonor.distance}km away
                    </span>
                  </p>
                  <p className="text-sm text-[var(--text-secondary)]">
                    Last Donation: {new Date(selectedDonor.last_donation_date).toLocaleDateString()}
                  </p>
                  {selectedDonor.is_critical_ready && (
                    <p className="text-sm text-red-600 font-medium">
                      ⚡ Critical Ready Donor
                    </p>
                  )}
                </div>
              </div>

              <div className="flex space-x-3 mt-6">
                <button
                  onClick={() => setShowContactModal(false)}
                  className="flex-1 bg-[var(--background)] border border-[var(--border-color)] text-[var(--text-primary)] py-2 px-4 rounded-lg hover:bg-[var(--card-background)] transition-colors"
                  disabled={submitting}
                >
                  Cancel
                </button>
                <button
                  onClick={submitContactRequest}
                  disabled={submitting}
                  className="flex-1 bg-[#ef4444] text-white py-2 px-4 rounded-lg hover:bg-[#ef4444]/90 transition-colors disabled:opacity-50"
                >
                  {submitting ? 'Sending...' : 'Send Request'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Record Donation Modal (Direct Request / Walk-in) */}
        {showDonationModal && donationTarget?.donor && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
            <div className="bg-[var(--card-background)] rounded-lg p-6 w-full max-w-md">
              <h3 className="text-xl font-bold text-[var(--text-primary)] mb-2">
                {donationTarget.contactRequest ? 'Confirm Donor Attendance & Donation' : 'Record Walk-in Donation'}
              </h3>
              <p className="text-sm text-[var(--text-secondary)] mb-4">
                Donor: <strong>{donationTarget.donor.name}</strong> ({donationTarget.donor.blood_type})
              </p>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-[var(--text-primary)] mb-1">
                    Component
                  </label>
                  <select
                    value={donationForm.component || 'whole_blood'}
                    onChange={(e) => {
                      const component = e.target.value;
                      const next = { ...donationForm, component };
                      if (component === 'sdp') {
                        next.expiryDate = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
                      }
                      setDonationForm(next);
                    }}
                    className="w-full p-2 border border-[var(--border-color)] rounded-lg bg-[var(--background)] text-[var(--text-primary)]"
                  >
                    <option value="whole_blood">Whole Blood (90/120d cooldown)</option>
                    <option value="sdp">SDP Platelets / Apheresis (48h gap, NBTC 2017)</option>
                  </select>
                </div>

                {donationForm.component === 'sdp' && (
                  <div className="space-y-3 p-3 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200">
                    <p className="text-xs font-medium text-amber-800 dark:text-amber-300">
                      SDP Pre-Checks (NBTC 2017)
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-xs text-[var(--text-secondary)] mb-1">Platelet Count</label>
                        <input
                          type="number"
                          min="0"
                          value={donationForm.plateletCount || ''}
                          onChange={(e) => setDonationForm({ ...donationForm, plateletCount: e.target.value })}
                          placeholder="e.g. 220000"
                          className="w-full p-2 text-sm border border-[var(--border-color)] rounded bg-[var(--background)] text-[var(--text-primary)]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[var(--text-secondary)] mb-1">Hb (g/dL, ≥12.5)</label>
                        <input
                          type="number"
                          step="0.1"
                          min="0"
                          value={donationForm.hemoglobin || ''}
                          onChange={(e) => setDonationForm({ ...donationForm, hemoglobin: e.target.value })}
                          placeholder="e.g. 13.2"
                          className="w-full p-2 text-sm border border-[var(--border-color)] rounded bg-[var(--background)] text-[var(--text-primary)]"
                        />
                      </div>
                    </div>
                    <label className="flex items-center space-x-2 text-xs text-[var(--text-primary)]">
                      <input
                        type="checkbox"
                        checked={donationForm.medsCheckPassed !== false}
                        onChange={(e) => setDonationForm({ ...donationForm, medsCheckPassed: e.target.checked })}
                        className="h-4 w-4"
                      />
                      <span>No recent aspirin / interfering medicines</span>
                    </label>
                  </div>
                )}

                <div>
                  <label className="block text-sm font-medium text-[var(--text-primary)] mb-1">
                    Units Donated
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="5"
                    value={donationForm.unitsDonated}
                    onChange={(e) => setDonationForm({ ...donationForm, unitsDonated: e.target.value })}
                    className="w-full p-2 border border-[var(--border-color)] rounded-lg bg-[var(--background)] text-[var(--text-primary)]"
                  />
                </div>

                <label className="flex items-center space-x-2 text-sm text-[var(--text-primary)]">
                  <input
                    type="checkbox"
                    checked={donationForm.addToInventory}
                    onChange={(e) => setDonationForm({ ...donationForm, addToInventory: e.target.checked })}
                    className="h-4 w-4"
                  />
                  <span>Also add donated unit(s) to blood bank inventory</span>
                </label>

                {donationForm.addToInventory && (
                  <div>
                    <label className="block text-sm font-medium text-[var(--text-primary)] mb-1">
                      Inventory Expiry Date
                    </label>
                    <input
                      type="date"
                      value={donationForm.expiryDate}
                      onChange={(e) => setDonationForm({ ...donationForm, expiryDate: e.target.value })}
                      className="w-full p-2 border border-[var(--border-color)] rounded-lg bg-[var(--background)] text-[var(--text-primary)]"
                    />
                  </div>
                )}

                <p className="text-xs text-[var(--text-secondary)]">
                  {donationForm.component === 'sdp'
                    ? 'SDP uses NBTC 2017 apheresis rules (48h gap, ≤2/week, ≤24/year, 28d post whole blood), decrements a kit & slot, and sets +5d expiry if added to inventory.'
                    : 'Recording this donation logs the exact date & time, updates donor eligibility (90/120 days), and schedules a thank-you email in 10 minutes.'}
                </p>
              </div>

              <div className="flex space-x-3 mt-6">
                <button
                  onClick={() => {
                    setShowDonationModal(false);
                    setDonationTarget(null);
                  }}
                  className="flex-1 bg-[var(--background)] border border-[var(--border-color)] text-[var(--text-primary)] py-2 px-4 rounded-lg hover:bg-[var(--card-background)] transition-colors"
                  disabled={submitting}
                >
                  Cancel
                </button>
                <button
                  onClick={submitRecordDonation}
                  disabled={submitting}
                  className="flex-1 bg-green-600 text-white py-2 px-4 rounded-lg hover:bg-green-700 transition-colors disabled:opacity-50"
                >
                  {submitting ? 'Saving...' : 'Confirm Donated'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </ProtectedRoute>
  );
};

export default ViewDonors;
