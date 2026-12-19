"use client"
import React, { useState, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { Building2, Users, Activity, TrendingUp, Package, KeyRound } from 'lucide-react';
import ProtectedRoute from '@/components/ProtectedRoute';
import AccessLogLink from '@/components/AccessLogLink';
import Link from 'next/link';

const BloodBankDashboard = () => {
  const { data: session } = useSession();
  const [inventoryStats, setInventoryStats] = useState({
    totalUnits: 0,
    bloodTypes: 0,
    expiringSoon: 0,
    expired: 0
  });
  const [bloodTypeBreakdown, setBloodTypeBreakdown] = useState({});
  const [loading, setLoading] = useState(true);
  const [telegram, setTelegram] = useState(null);
  const [plainKey, setPlainKey] = useState(null);
  const [plainOtp, setPlainOtp] = useState(null);
  const [keyMasked, setKeyMasked] = useState(false);
  const [otpMasked, setOtpMasked] = useState(false);
  const [telegramBusy, setTelegramBusy] = useState(false);

  useEffect(() => {
    fetchInventoryStats();
    fetchTelegram();
  }, []);

  const fetchTelegram = async () => {
    try {
      const response = await fetch('/api/bloodbank/telegram');
      if (response.ok) setTelegram(await response.json());
    } catch (error) {
      console.error('Error fetching telegram status:', error);
    }
  };

  const telegramAction = async (action) => {
    setTelegramBusy(true);
    try {
      const response = await fetch('/api/bloodbank/telegram', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action })
      });
      const data = await response.json();
      if (!response.ok) {
        alert(data.error || 'Request failed');
        return;
      }
      if (action === 'generate_key') {
        setPlainKey(data.key);
        setKeyMasked(false);
        setPlainOtp(null);
        setOtpMasked(false);
      }
      if (action === 'mint_otp') {
        setPlainOtp(data.otp);
        setOtpMasked(false);
      }
      if (action === 'revoke') {
        setPlainKey(null);
        setPlainOtp(null);
        setKeyMasked(false);
        setOtpMasked(false);
      }
      await fetchTelegram();
    } catch (error) {
      console.error('Telegram action failed:', error);
    } finally {
      setTelegramBusy(false);
    }
  };

  const copySecret = async (value, kind) => {
    if (!value) return;
    await navigator.clipboard.writeText(value);
    if (kind === 'key') {
      setKeyMasked(true);
      setPlainKey(null);
    }
    if (kind === 'otp') {
      setOtpMasked(true);
      setPlainOtp(null);
    }
  };

  const fetchInventoryStats = async () => {
    try {
      const response = await fetch('/api/inventory');
      if (response.ok) {
        const data = await response.json();
        const inventory = data.inventory || [];
        
        const today = new Date();
        const expiringSoon = inventory.filter(item => {
          const expiry = new Date(item.expiry_date);
          const daysUntilExpiry = Math.ceil((expiry - today) / (1000 * 60 * 60 * 24));
          return daysUntilExpiry <= 30 && daysUntilExpiry > 0;
        }).length;
        
        const expired = inventory.filter(item => 
          new Date(item.expiry_date) <= today
        ).length;
        
        const bloodTypes = [...new Set(inventory.map(item => item.blood_type))].length;
        const totalUnits = inventory.reduce((sum, item) => sum + item.units_available, 0);
        
        // Calculate blood type breakdown
        const breakdown = {};
        const allBloodTypes = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
        
        // Initialize all blood types with 0
        allBloodTypes.forEach(type => {
          breakdown[type] = 0;
        });
        
        // Add actual units from inventory
        inventory.forEach(item => {
          if (breakdown.hasOwnProperty(item.blood_type)) {
            breakdown[item.blood_type] += item.units_available;
          }
        });
        
        setInventoryStats({
          totalUnits,
          bloodTypes,
          expiringSoon,
          expired
        });
        setBloodTypeBreakdown(breakdown);
      }
    } catch (error) {
      console.error('Error fetching inventory stats:', error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <ProtectedRoute allowedRoles={['bloodbank_admin']}>
      <div className="min-h-screen bg-[var(--background)] py-8">
        <div className="container mx-auto px-4 max-w-6xl">
          {/* Header */}
          <div className="mb-8">
            <div className="flex items-center space-x-2 mb-4">
              <Building2 className="h-8 w-8 text-[#ef4444]" />
              <h1 className="text-3xl font-bold text-[var(--text-primary)]">Blood Bank Dashboard</h1>
            </div>
            <p className="text-[var(--text-secondary)]">Welcome back, {session?.user?.name || session?.user?.email}!</p>
            <AccessLogLink />
          </div>

        {/* Stats Cards */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
          <div className="bg-[var(--card-background)] p-6 rounded-lg border border-[var(--border-color)]">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-[var(--text-secondary)]">Total Units</p>
                <p className="text-2xl font-bold text-[var(--text-primary)]">{loading ? '...' : inventoryStats.totalUnits}</p>
              </div>
              <Activity className="h-8 w-8 text-[#ef4444]" />
            </div>
          </div>
          
          <div className="bg-[var(--card-background)] p-6 rounded-lg border border-[var(--border-color)]">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-[var(--text-secondary)]">Blood Types</p>
                <p className="text-2xl font-bold text-[var(--text-primary)]">{loading ? '...' : inventoryStats.bloodTypes}</p>
              </div>
              <Package className="h-8 w-8 text-[#ef4444]" />
            </div>
          </div>
          
          <div className="bg-[var(--card-background)] p-6 rounded-lg border border-[var(--border-color)]">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-[var(--text-secondary)]">Expiring Soon</p>
                <p className="text-2xl font-bold text-orange-500">{loading ? '...' : inventoryStats.expiringSoon}</p>
              </div>
              <TrendingUp className="h-8 w-8 text-orange-500" />
            </div>
          </div>
          
          <div className="bg-[var(--card-background)] p-6 rounded-lg border border-[var(--border-color)]">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-[var(--text-secondary)]">Expired Items</p>
                <p className="text-2xl font-bold text-red-500">{loading ? '...' : inventoryStats.expired}</p>
              </div>
              <Activity className="h-8 w-8 text-red-500" />
            </div>
          </div>
        </div>

        {/* Main Content */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Blood Type Breakdown */}
          <div className="bg-[var(--card-background)] p-6 rounded-lg border border-[var(--border-color)]">
            <h2 className="text-xl font-semibold text-[var(--text-primary)] mb-4 flex items-center">
              <Activity className="h-5 w-5 mr-2" />
              Blood Type Inventory
            </h2>
            {loading ? (
              <div className="text-center py-8">
                <p className="text-[var(--text-secondary)]">Loading inventory...</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                {Object.entries(bloodTypeBreakdown).map(([bloodType, units]) => (
                  <div key={bloodType} className="flex justify-between items-center p-3 bg-[var(--background)] rounded-lg border border-[var(--border-color)]">
                    <span className="font-medium text-[var(--text-primary)]">{bloodType}</span>
                    <span className={`font-bold ${units > 0 ? 'text-green-600' : 'text-red-500'}`}>
                      {units} units
                    </span>
                  </div>
                ))}
              </div>
            )}
            {!loading && Object.values(bloodTypeBreakdown).every(units => units === 0) && (
              <div className="text-center py-4 mt-4 bg-[var(--background)] rounded-lg border border-[var(--border-color)]">
                <p className="text-[var(--text-secondary)]">No inventory available</p>
                <p className="text-sm text-[var(--text-secondary)] mt-1">
                  Start by adding blood units to your inventory
                </p>
              </div>
            )}
          </div>

          {/* Quick Actions */}
          <div className="bg-[var(--card-background)] p-6 rounded-lg border border-[var(--border-color)]">
            <h2 className="text-xl font-semibold text-[var(--text-primary)] mb-4">Quick Actions</h2>
            <div className="space-y-3">
              <Link href="/inventory">
                <button className="w-full text-left p-4 bg-[#ef4444] text-white rounded-lg hover:bg-[#ef4444]/90 transition-colors">
                  <div className="flex items-center">
                    <Activity className="h-5 w-5 mr-3" />
                    <div>
                      <div className="font-medium">Manage Inventory</div>
                      <div className="text-sm opacity-90">Add or update blood units</div>
                    </div>
                  </div>
                </button>
              </Link>
              
              <div className="p-4 border border-[var(--border-color)] rounded-lg space-y-3">
                <div className="flex items-center">
                  <KeyRound className="h-5 w-5 mr-2 text-[#ef4444]" />
                  <div className="font-medium text-[var(--text-primary)]">Telegram stock bot</div>
                </div>
                <p className="text-sm text-[var(--text-secondary)]">
                  Generate a key, then a one-time code. In Telegram send the key, then the code.
                </p>
                {telegram?.botUsername && (
                  <a
                    className="text-sm text-[#ef4444] underline"
                    href={`https://t.me/${telegram.botUsername.replace(/^@/, '')}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open @{telegram.botUsername.replace(/^@/, '')}
                  </a>
                )}
                <p className="text-xs text-[var(--text-secondary)]">
                  {telegram?.hasKey ? `Key prefix ${telegram.prefix} · ${telegram.linkedCount} chat(s) linked` : 'No key yet'}
                </p>
                {(plainKey || keyMasked) && (
                  <div className="flex items-center gap-2 bg-[var(--background)] p-2 rounded">
                    <span className="text-sm break-all font-mono">
                      {keyMasked || !plainKey ? 'Auth key: ••••••••••••••••' : `Auth key: ${plainKey}`}
                    </span>
                    {plainKey && !keyMasked && (
                      <button type="button" className="text-xs text-[#ef4444] shrink-0" onClick={() => copySecret(plainKey, 'key')}>
                        Copy
                      </button>
                    )}
                  </div>
                )}
                {(plainOtp || otpMasked) && (
                  <div className="flex items-center gap-2 bg-[var(--background)] p-2 rounded">
                    <span className="text-lg font-mono">
                      {otpMasked || !plainOtp ? 'OTP: ••••••' : `OTP: ${plainOtp}`}
                    </span>
                    {plainOtp && !otpMasked && (
                      <button type="button" className="text-xs text-[#ef4444] shrink-0" onClick={() => copySecret(plainOtp, 'otp')}>
                        Copy
                      </button>
                    )}
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={telegramBusy}
                    onClick={() => telegramAction('generate_key')}
                    className="px-3 py-2 text-sm bg-[#ef4444] text-white rounded-lg disabled:opacity-50"
                  >
                    {telegram?.hasKey ? 'Rotate key (old key dies)' : 'Generate key'}
                  </button>
                  <button
                    type="button"
                    disabled={telegramBusy || !telegram?.hasKey}
                    onClick={() => telegramAction('mint_otp')}
                    className="px-3 py-2 text-sm border border-[var(--border-color)] rounded-lg disabled:opacity-50"
                  >
                    Show OTP
                  </button>
                  <button
                    type="button"
                    disabled={telegramBusy || !telegram?.hasKey}
                    onClick={() => telegramAction('revoke')}
                    className="px-3 py-2 text-sm text-red-600 disabled:opacity-50"
                  >
                    Revoke
                  </button>
                </div>
                {telegram?.attestations && (
                  <div className="grid grid-cols-2 gap-1 text-xs text-[var(--text-secondary)]">
                    {telegram.attestations.map((row) => (
                      <div key={row.blood_type}>
                        {row.blood_type}: {row.units_reported} · {row.age_label}
                      </div>
                    ))}
                  </div>
                )}
              </div>
              
              <Link href="/donors">
                <button className="w-full text-left p-4 bg-[var(--background)] border border-[var(--border-color)] rounded-lg hover:bg-[var(--card-background)] transition-colors">
                  <div className="flex items-center">
                    <Users className="h-5 w-5 mr-3 text-[var(--text-secondary)]" />
                    <div>
                      <div className="font-medium text-[var(--text-primary)]">View Donors</div>
                      <div className="text-sm text-[var(--text-secondary)]">Manage donor records</div>
                    </div>
                  </div>
                </button>
              </Link>
            </div>
          </div>
        </div>
      </div>
      </div>
    </ProtectedRoute>
  );
};

export default BloodBankDashboard;
