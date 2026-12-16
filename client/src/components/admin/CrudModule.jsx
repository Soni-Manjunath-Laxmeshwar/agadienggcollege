import React, { useState, useEffect, useCallback } from 'react';
import { PlusCircle, Pencil, Trash2, X, RefreshCw } from 'lucide-react';

/**
 * Reusable Admin CRUD panel for managing list + create/edit/delete modules.
 */
export default function CrudModule({
  title,
  subtitle,
  endpoint,
  authToken,
  onAuthError,
  onNotify,
  onDataChange,
  fields,
  columns,
  submitLabel = 'Save Record',
  idField = 'id'
}) {
  const buildInitialForm = useCallback(() => {
    const obj = {};
    fields.forEach((f) => {
      obj[f.name] = f.defaultValue !== undefined ? f.defaultValue : '';
    });
    return obj;
  }, [fields]);

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(buildInitialForm);

  useEffect(() => {
    setForm(buildInitialForm());
    setEditingId(null);
  }, [endpoint, buildInitialForm]);

  const fetchItems = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(endpoint, {
        headers: { Authorization: `Basic ${authToken}` }
      });
      const data = await res.json();
      if (res.status === 401 || res.status === 403) {
        onAuthError(data.error || 'Session expired. Please sign in again.');
        return;
      }
      if (data.success) setItems(data.data || []);
    } catch (err) {
      onNotify('error', err.message || 'Failed to load records.');
    } finally {
      setLoading(false);
    }
  }, [endpoint, authToken, onAuthError, onNotify]);

  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const isEdit = editingId !== null;
      const targetUrl = isEdit ? `${endpoint}/${editingId}` : endpoint;
      const res = await fetch(targetUrl, {
        method: isEdit ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Basic ${authToken}`
        },
        body: JSON.stringify(form)
      });
      const data = await res.json();
      if (res.status === 401 || res.status === 403) {
        onAuthError(data.error || 'Session expired. Please sign in again.');
        return;
      }
      if (data.success) {
        onNotify('success', isEdit ? `${title} record updated.` : `${title} record added.`);
        setForm(buildInitialForm());
        setEditingId(null);
        await fetchItems();
        if (onDataChange) onDataChange();
      } else {
        onNotify('error', data.error || 'Operation failed.');
      }
    } catch (err) {
      onNotify('error', err.message || 'Network error.');
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (item) => {
    const next = {};
    fields.forEach((f) => {
      let val = item[f.name];
      if (f.type === 'checkbox') {
        val = Boolean(val);
      } else if (val === null || val === undefined) {
        val = f.defaultValue !== undefined ? f.defaultValue : '';
      }
      next[f.name] = val;
    });
    setForm(next);
    setEditingId(item[idField]);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this item?')) return;
    try {
      const res = await fetch(`${endpoint}/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Basic ${authToken}` }
      });
      const data = await res.json();
      if (res.status === 401 || res.status === 403) {
        onAuthError(data.error || 'Session expired.');
        return;
      }
      if (data.success) {
        onNotify('success', 'Record deleted successfully.');
        if (editingId === id) {
          setEditingId(null);
          setForm(buildInitialForm());
        }
        await fetchItems();
        if (onDataChange) onDataChange();
      } else {
        onNotify('error', data.error || 'Delete failed.');
      }
    } catch (err) {
      onNotify('error', err.message || 'Delete failed.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Create / Edit Form Card */}
      <div className="bg-white rounded-2xl border border-stone-200 p-6 sm:p-8 shadow-sm">
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-stone-900">
              {editingId !== null ? `Edit ${title}` : `Add ${title}`}
            </h2>
            {subtitle && <p className="text-xs text-stone-500 mt-1">{subtitle}</p>}
          </div>
          {editingId !== null && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setForm(buildInitialForm());
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-bold bg-stone-100 hover:bg-stone-200 text-stone-700 flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" />
              <span>Cancel Edit</span>
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {fields.map((field) => {
            const colSpan = field.fullWidth ? 'sm:col-span-2' : '';
            if (field.type === 'textarea') {
              return (
                <div key={field.name} className={colSpan}>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    {field.label} {field.required && '*'}
                  </label>
                  <textarea
                    rows={field.rows || 3}
                    required={field.required}
                    placeholder={field.placeholder || ''}
                    value={form[field.name] ?? ''}
                    onChange={(e) => setForm({ ...form, [field.name]: e.target.value })}
                    className="w-full px-3.5 py-2 bg-[#faf8f5] border border-stone-300 rounded-lg text-xs focus:ring-2 focus:ring-yellow-500 focus:outline-none"
                  />
                </div>
              );
            }
            if (field.type === 'select') {
              return (
                <div key={field.name} className={colSpan}>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    {field.label} {field.required && '*'}
                  </label>
                  <select
                    required={field.required}
                    value={form[field.name] ?? ''}
                    onChange={(e) => setForm({ ...form, [field.name]: e.target.value })}
                    className="w-full px-3.5 py-2 bg-[#faf8f5] border border-stone-300 rounded-lg text-xs focus:ring-2 focus:ring-yellow-500 focus:outline-none"
                  >
                    {(field.options || []).map((opt) => {
                      const val = typeof opt === 'object' ? opt.value : opt;
                      const lbl = typeof opt === 'object' ? opt.label : opt;
                      return (
                        <option key={val} value={val}>
                          {lbl}
                        </option>
                      );
                    })}
                  </select>
                </div>
              );
            }
            if (field.type === 'checkbox') {
              return (
                <div key={field.name} className={`flex items-center gap-2 pt-2 ${colSpan}`}>
                  <input
                    id={`fld-${field.name}`}
                    type="checkbox"
                    checked={Boolean(form[field.name])}
                    onChange={(e) => setForm({ ...form, [field.name]: e.target.checked ? 1 : 0 })}
                    className="w-4 h-4 accent-[#2b1408] rounded"
                  />
                  <label htmlFor={`fld-${field.name}`} className="text-xs font-bold text-stone-700">
                    {field.label}
                  </label>
                </div>
              );
            }
            return (
              <div key={field.name} className={colSpan}>
                <label className="block text-xs font-bold text-stone-700 mb-1">
                  {field.label} {field.required && '*'}
                </label>
                <input
                  type={field.type || 'text'}
                  required={field.required}
                  disabled={editingId !== null && field.disableOnEdit}
                  placeholder={field.placeholder || ''}
                  value={form[field.name] ?? ''}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      [field.name]: field.type === 'number' ? Number(e.target.value) : e.target.value
                    })
                  }
                  className="w-full px-3.5 py-2 bg-[#faf8f5] border border-stone-300 rounded-lg text-xs focus:ring-2 focus:ring-yellow-500 focus:outline-none disabled:opacity-60"
                />
              </div>
            );
          })}

          <div className="sm:col-span-2 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 bg-[#2b1408] hover:bg-[#3d1f0f] disabled:opacity-60 text-yellow-300 rounded-lg text-xs font-bold inline-flex items-center gap-2 border border-yellow-500/40 shadow transition-colors"
            >
              <PlusCircle className="w-3.5 h-3.5 text-yellow-400" />
              <span>{saving ? 'Saving...' : editingId !== null ? `Update ${title}` : submitLabel}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Records List Card */}
      <div className="bg-white rounded-2xl border border-stone-200 p-6 shadow-sm">
        <div className="flex items-center justify-between pb-4 border-b border-stone-200 mb-4">
          <h3 className="text-sm font-bold text-stone-900">
            Manage {title} ({items.length})
          </h3>
          <button
            type="button"
            onClick={fetchItems}
            className="px-3 py-1.5 bg-[#faf8f5] hover:bg-stone-100 rounded-lg text-xs font-semibold flex items-center gap-1.5 border border-stone-200"
          >
            <RefreshCw className="w-3 h-3 text-yellow-600" />
            <span>Refresh</span>
          </button>
        </div>

        {loading ? (
          <div className="py-10 text-center text-xs text-stone-400">Loading {title.toLowerCase()}...</div>
        ) : items.length === 0 ? (
          <div className="py-10 text-center text-xs text-stone-400">No records found yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#faf8f5] text-stone-600 border-b border-stone-200 uppercase text-[10px]">
                <tr>
                  {columns.map((col) => (
                    <th key={col.key} className="p-3">
                      {col.label}
                    </th>
                  ))}
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {items.map((item) => (
                  <tr key={item[idField]} className="hover:bg-[#faf8f5]">
                    {columns.map((col) => (
                      <td key={col.key} className="p-3 align-top">
                        {col.render ? col.render(item) : item[col.key] || '—'}
                      </td>
                    ))}
                    <td className="p-3 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        onClick={() => handleEdit(item)}
                        className="px-2.5 py-1 rounded bg-amber-50 hover:bg-amber-100 text-[#2b1408] border border-amber-200 font-semibold inline-flex items-center gap-1"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(item[idField])}
                        className="px-2.5 py-1 rounded bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 font-semibold inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Delete</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
