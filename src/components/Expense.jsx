// src/components/Expense.jsx
import React, { useState, useEffect, useMemo } from 'react';
import {
  Plus, X, DollarSign, TrendingDown, Wallet,
  Edit2, ChevronLeft, ChevronRight, Save
} from 'lucide-react';
import { addDoc, getDocs, deleteDoc, updateDoc, query, orderBy, clinicCollection, clinicDoc } from '../utils/firebase';
import { useAuth } from '../context/AuthContext';
import { useDialog } from '../context/DialogContext';
import { formatDateDDMMMYYYY } from '../utils/dateUtils';
import DateInput from './DateInput';

// Helper functions
const formatDate = (isoString) => formatDateDDMMMYYYY(isoString);

const getTodayDate = () => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return today;
};

const isToday = (dateString) => {
  const date = new Date(dateString);
  const today = getTodayDate();
  return date.toDateString() === today.toDateString();
};

// Modern StatsCard Component
function StatsCard({ title, value, isCurrency = false, icon: Icon, color = 'purple' }) {
  const colorClasses = {
    purple: 'from-purple-600 to-indigo-600',
    blue: 'from-blue-600 to-cyan-600',
    green: 'from-green-600 to-emerald-600',
    orange: 'from-orange-600 to-red-600',
    emerald: 'from-emerald-600 to-teal-600',
    red: 'from-red-600 to-pink-600',
    teal: 'from-teal-600 to-cyan-600',
  };

  return (
    <div className={`bg-gradient-to-r ${colorClasses[color]} rounded-xl shadow-lg p-3 sm:p-4 text-white transition-all relative overflow-hidden`}>
      <div className="absolute inset-0 opacity-10">
        <div className="absolute -right-4 -top-4 w-20 h-20 bg-white rounded-full"></div>
        <div className="absolute -left-2 -bottom-2 w-16 h-16 bg-white rounded-full"></div>
      </div>
      <div className="relative z-10">
        <div className="flex justify-between items-start mb-1 sm:mb-2">
          <p className="text-white/80 text-xs sm:text-sm font-medium">{title}</p>
          {Icon && <Icon size={16} sm:size={20} className="text-white/50" />}
        </div>
        <p className="text-xl sm:text-3xl font-bold mt-1">
          {isCurrency && '₨'}
          {isCurrency
            ? typeof value === 'number' ? value.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 }) : value
            : value
          }
        </p>
      </div>
    </div>
  );
}

// Edit Modal Component
function EditModal({ isOpen, onClose, item, type, onSave }) {
  const { showAlert } = useDialog();
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState('');

  useEffect(() => {
    if (item) {
      setName(item.name || '');
      setAmount(item.amount || '');
      if (item.createdAt) {
        const dateObj = new Date(item.createdAt);
        setDate(dateObj.toISOString().split('T')[0]);
      }
    }
  }, [item]);

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!name.trim()) return showAlert({ title: 'Required', message: 'Please enter name.', type: 'warning' });
    if (!amount || parseFloat(amount) <= 0) return showAlert({ title: 'Invalid Amount', message: 'Please enter valid amount.', type: 'warning' });
    if (!date) return showAlert({ title: 'Required', message: 'Please select date.', type: 'warning' });

    onSave({
      name: name.trim(),
      amount: parseFloat(amount).toFixed(2),
      createdAt: new Date(date).toISOString()
    });
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-white rounded-xl max-w-md w-full p-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-between items-center mb-4">
          <h3 className="text-xl font-bold text-gray-800 flex items-center gap-2">
            <Edit2 size={20} /> Edit {type === 'income' ? 'Income' : 'Expense'}
          </h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <X size={24} />
          </button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {type === 'income' ? 'Income' : 'Expense'} Name <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-indigo-500"
                placeholder={`Enter ${type === 'income' ? 'income' : 'expense'} name`}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Amount (Rs.) <span className="text-red-500">*</span>
              </label>
              <input
                type="number"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-indigo-500"
                placeholder="Enter amount"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Date <span className="text-red-500">*</span>
              </label>
              <DateInput
                value={date}
                onChange={(val) => setDate(val)}
              />
            </div>
            <div className="flex gap-3 pt-4">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-2 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200 transition-all font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 py-2 rounded-lg bg-[#009999] text-white hover:bg-[#007f7f] transition-all flex items-center justify-center gap-2 font-bold"
              >
                <Save size={16} /> Save Changes
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function Expense({ setCurrentPage, records }) {
  const [allIncomes, setAllIncomes] = useState([]);
  const [allExpenses, setAllExpenses] = useState([]);
  const [incomes, setIncomes] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState('all'); // 'today', 'week', 'month', 'all'

  // Pagination states
  const [incomePage, setIncomePage] = useState(1);
  const [expensePage, setExpensePage] = useState(1);
  const [incomeHasMore, setIncomeHasMore] = useState(true);
  const [expenseHasMore, setExpenseHasMore] = useState(true);
  const itemsPerPage = 10;

  // Form states
  const [incomeName, setIncomeName] = useState('');
  const [incomeAmount, setIncomeAmount] = useState('');
  const [expenseName, setExpenseName] = useState('');
  const [expenseAmount, setExpenseAmount] = useState('');

  // Edit states
  const { clinicId } = useAuth();
  const { showAlert, showConfirm, toast } = useDialog();

  const [editingItem, setEditingItem] = useState(null);
  const [editType, setEditType] = useState(null);
  const [showEditModal, setShowEditModal] = useState(false);

  // Load all data from Firestore scoped to clinicId
  useEffect(() => {
    if (!clinicId) return;
    const fetchData = async () => {
      try {
        const incomesQuery = query(clinicCollection(clinicId, 'otherIncomes'), orderBy('createdAt', 'desc'));
        const incomesSnapshot = await getDocs(incomesQuery);
        const incomesData = incomesSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        setAllIncomes(incomesData);

        const expensesQuery = query(clinicCollection(clinicId, 'expenses'), orderBy('createdAt', 'desc'));
        const expensesSnapshot = await getDocs(expensesQuery);
        const expensesData = expensesSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        setAllExpenses(expensesData);
      } catch (error) {
        console.error('Error loading data:', error);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [clinicId]);

  // Filter data based on selected filter type
  useEffect(() => {
    const filterData = (data) => {
      if (filterType === 'today') {
        return data.filter(item => isToday(item.createdAt));
      } else if (filterType === 'week') {
        const weekAgo = new Date();
        weekAgo.setDate(weekAgo.getDate() - 7);
        return data.filter(item => new Date(item.createdAt) >= weekAgo);
      } else if (filterType === 'month') {
        const monthAgo = new Date();
        monthAgo.setMonth(monthAgo.getMonth() - 1);
        return data.filter(item => new Date(item.createdAt) >= monthAgo);
      }
      return data;
    };

    setIncomes(filterData(allIncomes));
    setExpenses(filterData(allExpenses));
    setIncomePage(1);
    setExpensePage(1);
  }, [filterType, allIncomes, allExpenses]);

  // Pagination logic
  const paginatedIncomes = useMemo(() => {
    const start = (incomePage - 1) * itemsPerPage;
    const end = start + itemsPerPage;
    setIncomeHasMore(end < incomes.length);
    return incomes.slice(start, end);
  }, [incomes, incomePage]);

  const paginatedExpenses = useMemo(() => {
    const start = (expensePage - 1) * itemsPerPage;
    const end = start + itemsPerPage;
    setExpenseHasMore(end < expenses.length);
    return expenses.slice(start, end);
  }, [expenses, expensePage]);

  const totalOtherIncome = incomes.reduce((sum, income) => sum + parseFloat(income.amount || 0), 0);
  const totalExpenses = expenses.reduce((sum, expense) => sum + parseFloat(expense.amount || 0), 0);

  // Add Income
  const addIncome = async () => {
    if (!incomeName.trim()) return showAlert({ title: 'Required', message: 'Please enter income name.', type: 'warning' });
    if (!incomeAmount || parseFloat(incomeAmount) <= 0) return showAlert({ title: 'Invalid Amount', message: 'Please enter a valid income amount.', type: 'warning' });

    try {
      const newIncome = {
        name: incomeName.trim(),
        amount: parseFloat(incomeAmount).toFixed(2),
        createdAt: new Date().toISOString(),
      };

      const docRef = await addDoc(clinicCollection(clinicId, 'otherIncomes'), newIncome);
      const incomeWithId = { ...newIncome, id: docRef.id };

      setAllIncomes(prev => [incomeWithId, ...prev]);
      setIncomeName('');
      setIncomeAmount('');
      toast('Income added successfully!', 'success');
    } catch (error) {
      console.error('Error adding income:', error);
      showAlert({ title: 'Error', message: 'Failed to add income: ' + error.message, type: 'error' });
    }
  };

  // Delete Income
  const deleteIncome = async (id) => {
    const ok = await showConfirm({
      title: 'Delete Income?',
      message: 'Are you sure you want to delete this income entry?',
      confirmText: 'Delete',
      danger: true,
    });
    if (!ok) return;

    try {
      await deleteDoc(clinicDoc(clinicId, 'otherIncomes', id));
      setAllIncomes(prev => prev.filter(income => income.id !== id));
      toast('Income deleted!', 'info');
    } catch (error) {
      console.error('Error deleting income:', error);
      showAlert({ title: 'Error', message: 'Failed to delete income: ' + error.message, type: 'error' });
    }
  };

  // Edit Income
  const editIncome = async (id, updatedData) => {
    try {
      await updateDoc(clinicDoc(clinicId, 'otherIncomes', id), updatedData);
      setAllIncomes(prev => prev.map(income =>
        income.id === id ? { ...income, ...updatedData } : income
      ));
      toast('Income updated successfully!', 'success');
      setShowEditModal(false);
      setEditingItem(null);
    } catch (error) {
      console.error('Error updating income:', error);
      showAlert({ title: 'Error', message: 'Failed to update income: ' + error.message, type: 'error' });
    }
  };

  // Add Expense
  const addExpense = async () => {
    if (!expenseName.trim()) return showAlert({ title: 'Required', message: 'Please enter expense name.', type: 'warning' });
    if (!expenseAmount || parseFloat(expenseAmount) <= 0) return showAlert({ title: 'Invalid Amount', message: 'Please enter a valid expense amount.', type: 'warning' });

    try {
      const newExpense = {
        name: expenseName.trim(),
        amount: parseFloat(expenseAmount).toFixed(2),
        createdAt: new Date().toISOString(),
      };

      const docRef = await addDoc(clinicCollection(clinicId, 'expenses'), newExpense);
      const expenseWithId = { ...newExpense, id: docRef.id };

      setAllExpenses(prev => [expenseWithId, ...prev]);
      setExpenseName('');
      setExpenseAmount('');
      toast('Expense added successfully!', 'success');
    } catch (error) {
      console.error('Error adding expense:', error);
      showAlert({ title: 'Error', message: 'Failed to add expense: ' + error.message, type: 'error' });
    }
  };

  // Delete Expense
  const deleteExpense = async (id) => {
    const ok = await showConfirm({
      title: 'Delete Expense?',
      message: 'Are you sure you want to delete this expense entry?',
      confirmText: 'Delete',
      danger: true,
    });
    if (!ok) return;

    try {
      await deleteDoc(clinicDoc(clinicId, 'expenses', id));
      setAllExpenses(prev => prev.filter(expense => expense.id !== id));
      toast('Expense deleted!', 'info');
    } catch (error) {
      console.error('Error deleting expense:', error);
      showAlert({ title: 'Error', message: 'Failed to delete expense: ' + error.message, type: 'error' });
    }
  };

  // Edit Expense
  const editExpense = async (id, updatedData) => {
    try {
      await updateDoc(clinicDoc(clinicId, 'expenses', id), updatedData);
      setAllExpenses(prev => prev.map(expense =>
        expense.id === id ? { ...expense, ...updatedData } : expense
      ));
      toast('Expense updated successfully!', 'success');
      setShowEditModal(false);
      setEditingItem(null);
    } catch (error) {
      console.error('Error updating expense:', error);
      showAlert({ title: 'Error', message: 'Failed to update expense: ' + error.message, type: 'error' });
    }
  };

  // Filter buttons
  const FilterButton = ({ type, label }) => (
    <button
      onClick={() => setFilterType(type)}
      className={`px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl text-xs sm:text-sm font-bold transition-all ${filterType === type
          ? 'bg-[#009999] text-white shadow-sm'
          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
        }`}
    >
      {label}
    </button>
  );

  if (loading) {
    return (
      <div className="p-12 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#009999] mx-auto mb-4"></div>
          <p className="text-slate-600 text-sm font-semibold">Loading Expense Data...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-3 sm:p-5 lg:p-6">
      <div className="w-full bg-white rounded-2xl shadow-sm border border-teal-100 p-4 sm:p-6">
        {/* Header with Filter Tabs Inline */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-gradient-to-br from-[#0a4a6e] to-[#009999] text-white shadow-sm">
              <Wallet size={24} />
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-[#0a2e52]">
              Expense Management
            </h1>
          </div>

          <div className="flex flex-wrap gap-2">
            <FilterButton type="today" label="Today" />
            <FilterButton type="week" label="Last 7 Days" />
            <FilterButton type="month" label="Last 30 Days" />
            <FilterButton type="all" label="All Time" />
          </div>
        </div>

        {/* Expense Summary Cards (Expense & Other Income Only) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 mb-6">
          <StatsCard
            title="Total Expenses"
            value={totalExpenses}
            isCurrency
            icon={TrendingDown}
            color="red"
          />
          <StatsCard
            title="Other Income"
            value={totalOtherIncome}
            isCurrency
            icon={DollarSign}
            color="emerald"
          />
        </div>

        {/* Add Income Section - Responsive */}
        <div className="border-2 border-green-200 rounded-lg p-4 sm:p-6 bg-green-50 mb-6">
          <h2 className="text-lg sm:text-xl font-semibold text-green-800 mb-4">Add Other Income</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Income Name <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                placeholder="e.g., Consultation Fee, Service"
                value={incomeName}
                onChange={(e) => setIncomeName(e.target.value)}
                className="w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-green-500 text-sm sm:text-base"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Amount (Rs.) <span className="text-red-500">*</span>
              </label>
              <input
                type="number"
                step="0.01"
                placeholder="Enter amount"
                value={incomeAmount}
                onChange={(e) => setIncomeAmount(e.target.value)}
                className="w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-green-500 text-sm sm:text-base"
              />
            </div>
            <div className="flex items-end">
              <button
                onClick={addIncome}
                className="w-full bg-green-600 text-white px-4 py-2 rounded-md hover:bg-green-700 flex items-center justify-center gap-2 transition-all active:scale-95 text-sm sm:text-base"
              >
                <Plus size={16} sm:size={18} /> Add Income
              </button>
            </div>
          </div>

          {/* Income List with Pagination */}
          {incomes.length > 0 && (
            <div className="mt-6">
              <div className="flex justify-between items-center mb-3">
                <h3 className="text-base sm:text-lg font-semibold text-gray-800">
                  Income History ({incomes.length} total)
                </h3>
                {filterType === 'all' && incomes.length > itemsPerPage && (
                  <div className="text-xs text-gray-500">
                    Page {incomePage} of {Math.ceil(incomes.length / itemsPerPage)}
                  </div>
                )}
              </div>
              <div className="bg-white rounded-lg shadow overflow-x-auto">
                <table className="w-full min-w-[500px]">
                  <thead className="bg-green-50">
                    <tr>
                      <th className="px-3 sm:px-5 py-2 sm:py-3 text-left text-xs sm:text-sm font-semibold text-gray-700">Date</th>
                      <th className="px-3 sm:px-5 py-2 sm:py-3 text-left text-xs sm:text-sm font-semibold text-gray-700">Name</th>
                      <th className="px-3 sm:px-5 py-2 sm:py-3 text-right text-xs sm:text-sm font-semibold text-gray-700">Amount</th>
                      <th className="px-3 sm:px-5 py-2 sm:py-3 text-center text-xs sm:text-sm font-semibold text-gray-700">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedIncomes.map((income) => (
                      <tr key={income.id} className="border-t hover:bg-gray-50">
                        <td className="px-3 sm:px-5 py-2 sm:py-3 text-xs sm:text-sm text-gray-600">{formatDate(income.createdAt)}</td>
                        <td className="px-3 sm:px-5 py-2 sm:py-3 text-xs sm:text-sm font-medium">{income.name}</td>
                        <td className="px-3 sm:px-5 py-2 sm:py-3 text-xs sm:text-sm text-right font-semibold text-green-700">
                          ₨{parseFloat(income.amount).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                        </td>
                        <td className="px-3 sm:px-5 py-2 sm:py-3 text-center">
                          <div className="flex items-center justify-center gap-2">
                            <button
                              onClick={() => {
                                setEditingItem(income);
                                setEditType('income');
                                setShowEditModal(true);
                              }}
                              className="text-blue-600 hover:text-blue-800 transition-colors"
                            >
                              <Edit2 size={16} sm:size={18} />
                            </button>
                            <button
                              onClick={() => deleteIncome(income.id)}
                              className="text-red-600 hover:text-red-800 transition-colors"
                            >
                              <X size={16} sm:size={18} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Pagination Controls */}
              {filterType === 'all' && incomes.length > itemsPerPage && (
                <div className="flex justify-between items-center mt-4 gap-2">
                  <button
                    onClick={() => setIncomePage(p => Math.max(1, p - 1))}
                    disabled={incomePage === 1}
                    className="px-3 py-1 rounded-md bg-gray-100 text-gray-600 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-200 transition-all flex items-center gap-1 text-sm"
                  >
                    <ChevronLeft size={14} /> Previous
                  </button>
                  <span className="text-xs sm:text-sm text-gray-600">
                    Page {incomePage} of {Math.ceil(incomes.length / itemsPerPage)}
                  </span>
                  <button
                    onClick={() => setIncomePage(p => incomeHasMore ? p + 1 : p)}
                    disabled={!incomeHasMore}
                    className="px-3 py-1 rounded-md bg-gray-100 text-gray-600 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-200 transition-all flex items-center gap-1 text-sm"
                  >
                    Next <ChevronRight size={14} />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Add Expense Section - Responsive */}
        <div className="border-2 border-red-200 rounded-lg p-4 sm:p-6 bg-red-50 mb-6">
          <h2 className="text-lg sm:text-xl font-semibold text-red-800 mb-4">Add Expense</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Expense Name <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                placeholder="e.g., Rent, Utilities, Salary"
                value={expenseName}
                onChange={(e) => setExpenseName(e.target.value)}
                className="w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-red-500 text-sm sm:text-base"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Amount (Rs.) <span className="text-red-500">*</span>
              </label>
              <input
                type="number"
                step="0.01"
                placeholder="Enter amount"
                value={expenseAmount}
                onChange={(e) => setExpenseAmount(e.target.value)}
                className="w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-red-500 text-sm sm:text-base"
              />
            </div>
            <div className="flex items-end">
              <button
                onClick={addExpense}
                className="w-full bg-red-600 text-white px-4 py-2 rounded-md hover:bg-red-700 flex items-center justify-center gap-2 transition-all active:scale-95 text-sm sm:text-base"
              >
                <Plus size={16} sm:size={18} /> Add Expense
              </button>
            </div>
          </div>

          {/* Expense List with Pagination */}
          {expenses.length > 0 && (
            <div className="mt-6">
              <div className="flex justify-between items-center mb-3">
                <h3 className="text-base sm:text-lg font-semibold text-gray-800">
                  Expense History ({expenses.length} total)
                </h3>
                {filterType === 'all' && expenses.length > itemsPerPage && (
                  <div className="text-xs text-gray-500">
                    Page {expensePage} of {Math.ceil(expenses.length / itemsPerPage)}
                  </div>
                )}
              </div>
              <div className="bg-white rounded-lg shadow overflow-x-auto">
                <table className="w-full min-w-[500px]">
                  <thead className="bg-red-50">
                    <tr>
                      <th className="px-3 sm:px-5 py-2 sm:py-3 text-left text-xs sm:text-sm font-semibold text-gray-700">Date</th>
                      <th className="px-3 sm:px-5 py-2 sm:py-3 text-left text-xs sm:text-sm font-semibold text-gray-700">Name</th>
                      <th className="px-3 sm:px-5 py-2 sm:py-3 text-right text-xs sm:text-sm font-semibold text-gray-700">Amount</th>
                      <th className="px-3 sm:px-5 py-2 sm:py-3 text-center text-xs sm:text-sm font-semibold text-gray-700">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedExpenses.map((expense) => (
                      <tr key={expense.id} className="border-t hover:bg-gray-50">
                        <td className="px-3 sm:px-5 py-2 sm:py-3 text-xs sm:text-sm text-gray-600">{formatDate(expense.createdAt)}</td>
                        <td className="px-3 sm:px-5 py-2 sm:py-3 text-xs sm:text-sm font-medium">{expense.name}</td>
                        <td className="px-3 sm:px-5 py-2 sm:py-3 text-xs sm:text-sm text-right font-semibold text-red-700">
                          ₨{parseFloat(expense.amount).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                        </td>
                        <td className="px-3 sm:px-5 py-2 sm:py-3 text-center">
                          <div className="flex items-center justify-center gap-2">
                            <button
                              onClick={() => {
                                setEditingItem(expense);
                                setEditType('expense');
                                setShowEditModal(true);
                              }}
                              className="text-blue-600 hover:text-blue-800 transition-colors"
                            >
                              <Edit2 size={16} sm:size={18} />
                            </button>
                            <button
                              onClick={() => deleteExpense(expense.id)}
                              className="text-red-600 hover:text-red-800 transition-colors"
                            >
                              <X size={16} sm:size={18} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Pagination Controls */}
              {filterType === 'all' && expenses.length > itemsPerPage && (
                <div className="flex justify-between items-center mt-4 gap-2">
                  <button
                    onClick={() => setExpensePage(p => Math.max(1, p - 1))}
                    disabled={expensePage === 1}
                    className="px-3 py-1 rounded-md bg-gray-100 text-gray-600 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-200 transition-all flex items-center gap-1 text-sm"
                  >
                    <ChevronLeft size={14} /> Previous
                  </button>
                  <span className="text-xs sm:text-sm text-gray-600">
                    Page {expensePage} of {Math.ceil(expenses.length / itemsPerPage)}
                  </span>
                  <button
                    onClick={() => setExpensePage(p => expenseHasMore ? p + 1 : p)}
                    disabled={!expenseHasMore}
                    className="px-3 py-1 rounded-md bg-gray-100 text-gray-600 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-200 transition-all flex items-center gap-1 text-sm"
                  >
                    Next <ChevronRight size={14} />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* End of Expense Management */}
      </div>

      {/* Edit Modal */}
      <EditModal
        isOpen={showEditModal}
        onClose={() => {
          setShowEditModal(false);
          setEditingItem(null);
        }}
        item={editingItem}
        type={editType}
        onSave={(updatedData) => {
          if (editType === 'income' && editingItem) {
            editIncome(editingItem.id, updatedData);
          } else if (editType === 'expense' && editingItem) {
            editExpense(editingItem.id, updatedData);
          }
        }}
      />
    </div>
  );
}