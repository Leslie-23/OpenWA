import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  Bot,
  Check,
  Clock,
  FlaskConical,
  Hand,
  Loader2,
  MessageSquareReply,
  Pencil,
  Plus,
  Save,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  autoReplyApi,
  type AutoReplyMatchType,
  type AutoReplyRule,
  type AutoReplySettings,
  type AutoReplyTestResult,
} from '../services/api';
import {
  useAutoReplyRulesQuery,
  useAutoReplySettingsQuery,
  useDeleteAutoReplyRuleMutation,
  useSaveAutoReplyRuleMutation,
  useSessionsQuery,
  useUpdateAutoReplySettingsMutation,
} from '../hooks/queries';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useRole } from '../hooks/useRole';
import { PageHeader } from '../components/PageHeader';
import './AutoReply.css';

type SettingsForm = Omit<AutoReplySettings, 'sessionId'>;

type RuleForm = {
  id?: string;
  name: string;
  matchType: AutoReplyMatchType;
  keywords: string;
  reply: string;
  priority: number;
  enabled: boolean;
};

const emptyRule: RuleForm = { name: '', matchType: 'contains', keywords: '', reply: '', priority: 100, enabled: true };
const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
const MATCH_TYPES: AutoReplyMatchType[] = ['contains', 'exact', 'startsWith', 'regex'];

function toSettingsForm(settings: AutoReplySettings): SettingsForm {
  const rest: Partial<AutoReplySettings> = { ...settings };
  delete rest.sessionId;
  return { ...(rest as SettingsForm), businessHours: settings.businessHours.map(day => ({ ...day })) };
}

function listTimezones(current: string): string[] {
  const intl = Intl as unknown as { supportedValuesOf?: (key: string) => string[] };
  const zones = intl.supportedValuesOf?.('timeZone') ?? [];
  return zones.includes(current) ? zones : [current, ...zones];
}

function Switch({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <label className="ar-switch" title={label}>
      <input
        type="checkbox"
        checked={checked}
        onChange={event => onChange(event.target.checked)}
        disabled={disabled}
        aria-label={label}
      />
      <span className="ar-switch-slider" />
    </label>
  );
}

export function AutoReply() {
  const { t } = useTranslation();
  useDocumentTitle(t('autoReply.title'));
  const { canWrite } = useRole();
  const { data: sessions = [], isLoading: loadingSessions } = useSessionsQuery();
  const [sessionId, setSessionId] = useState('');
  const { data: settings, isLoading: loadingSettings } = useAutoReplySettingsQuery(sessionId);
  const { data: rules = [], isLoading: loadingRules } = useAutoReplyRulesQuery(sessionId);
  const updateSettings = useUpdateAutoReplySettingsMutation();
  const saveRule = useSaveAutoReplyRuleMutation();
  const deleteRule = useDeleteAutoReplyRuleMutation();

  const [form, setForm] = useState<SettingsForm | null>(null);
  const [ruleForm, setRuleForm] = useState<RuleForm | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AutoReplyRule | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [testText, setTestText] = useState('');
  const [testResult, setTestResult] = useState<AutoReplyTestResult | null>(null);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    if (!sessionId && sessions.length > 0) setSessionId(sessions[0].id);
  }, [sessionId, sessions]);

  useEffect(() => {
    setForm(settings ? toSettingsForm(settings) : null);
  }, [settings]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  const isDirty = useMemo(
    () => !!form && !!settings && JSON.stringify(form) !== JSON.stringify(toSettingsForm(settings)),
    [form, settings],
  );
  const timezones = useMemo(() => listTimezones(form?.timezone ?? 'UTC'), [form?.timezone]);
  const disabled = !canWrite;

  const errorMessage = (err: unknown) => (err instanceof Error ? err.message : t('common.unknownError'));

  const persistSettings = async (data: Partial<SettingsForm>, successKey: string) => {
    try {
      await updateSettings.mutateAsync({ sessionId, data });
      setToast({ type: 'success', message: t(successKey) });
    } catch (err) {
      setToast({ type: 'error', message: t('autoReply.toasts.saveFailed', { message: errorMessage(err) }) });
    }
  };

  // The master switch saves immediately so it can't be forgotten in an unsaved form.
  const toggleMaster = (enabled: boolean) =>
    persistSettings({ enabled }, enabled ? 'autoReply.toasts.enabled' : 'autoReply.toasts.disabled');

  const saveSettingsForm = () => {
    if (!form) return;
    // `enabled` is owned by the master switch, which saves on its own.
    const rest: Partial<SettingsForm> = {
      ...form,
      businessInfo: form.businessInfo?.trim() || null,
      catalogUrl: form.catalogUrl?.trim() || null,
      productLinkBase: form.productLinkBase?.trim() || null,
    };
    delete rest.enabled;
    void persistSettings(rest, 'autoReply.toasts.settingsSaved');
  };

  const updateDay = (index: number, patch: Partial<SettingsForm['businessHours'][number]>) => {
    if (!form) return;
    const businessHours = form.businessHours.map((day, i) => (i === index ? { ...day, ...patch } : day));
    setForm({ ...form, businessHours });
  };

  const handleSaveRule = async () => {
    if (!ruleForm) return;
    const keywords = ruleForm.keywords
      .split(/[,\n]/)
      .map(keyword => keyword.trim())
      .filter(Boolean);
    try {
      await saveRule.mutateAsync({
        sessionId,
        id: ruleForm.id,
        data: {
          name: ruleForm.name.trim(),
          matchType: ruleForm.matchType,
          keywords,
          reply: ruleForm.reply,
          priority: Number(ruleForm.priority) || 0,
          enabled: ruleForm.enabled,
        },
      });
      setToast({
        type: 'success',
        message: t(ruleForm.id ? 'autoReply.toasts.ruleUpdated' : 'autoReply.toasts.ruleCreated'),
      });
      setRuleForm(null);
    } catch (err) {
      setToast({ type: 'error', message: t('autoReply.toasts.saveFailed', { message: errorMessage(err) }) });
    }
  };

  const toggleRule = async (rule: AutoReplyRule, enabled: boolean) => {
    try {
      await saveRule.mutateAsync({ sessionId, id: rule.id, data: { enabled } });
    } catch (err) {
      setToast({ type: 'error', message: t('autoReply.toasts.saveFailed', { message: errorMessage(err) }) });
    }
  };

  const handleDeleteRule = async () => {
    if (!deleteTarget) return;
    try {
      await deleteRule.mutateAsync({ sessionId, id: deleteTarget.id });
      setToast({ type: 'success', message: t('autoReply.toasts.ruleDeleted') });
      setDeleteTarget(null);
    } catch (err) {
      setToast({ type: 'error', message: t('autoReply.toasts.saveFailed', { message: errorMessage(err) }) });
    }
  };

  const runTest = async () => {
    if (!testText.trim()) return;
    setTesting(true);
    try {
      setTestResult(await autoReplyApi.test(sessionId, testText));
    } catch (err) {
      setToast({ type: 'error', message: errorMessage(err) });
    } finally {
      setTesting(false);
    }
  };

  const ruleFormValid =
    !!ruleForm && !!ruleForm.name.trim() && !!ruleForm.reply.trim() && /[^,\s]/.test(ruleForm.keywords);

  if (loadingSessions) {
    return (
      <div className="auto-reply-page ar-center">
        <Loader2 className="animate-spin" size={32} />
      </div>
    );
  }

  return (
    <div className="auto-reply-page">
      {toast && (
        <div className={`ar-toast ${toast.type}`}>
          {toast.type === 'success' ? <Check size={18} /> : <AlertTriangle size={18} />}
          <span>{toast.message}</span>
          <button className="ar-toast-close" onClick={() => setToast(null)} aria-label={t('common.close')}>
            <X size={16} />
          </button>
        </div>
      )}

      <PageHeader
        title={t('autoReply.title')}
        subtitle={t('autoReply.subtitle')}
        actions={
          <select
            className="ar-session-select"
            value={sessionId}
            onChange={event => {
              setSessionId(event.target.value);
              setTestResult(null);
            }}
          >
            {sessions.length === 0 && <option value="">{t('autoReply.noSessions')}</option>}
            {sessions.map(session => (
              <option key={session.id} value={session.id}>
                {session.name}
              </option>
            ))}
          </select>
        }
      />

      {sessions.length === 0 ? (
        <div className="ar-empty">
          <Bot size={48} strokeWidth={1} />
          <h3>{t('autoReply.empty.noSessionsTitle')}</h3>
          <p>{t('autoReply.empty.noSessionsDesc')}</p>
        </div>
      ) : loadingSettings || !form ? (
        <div className="ar-center">
          <Loader2 className="animate-spin" size={28} />
        </div>
      ) : (
        <div className="ar-layout">
          <section className={`ar-card ar-master ${form.enabled ? 'on' : ''}`}>
            <div className="ar-card-title">
              <Bot size={22} />
              <div>
                <h2>{t(form.enabled ? 'autoReply.master.on' : 'autoReply.master.off')}</h2>
                <p>{t('autoReply.master.description')}</p>
              </div>
            </div>
            <Switch
              checked={form.enabled}
              onChange={value => void toggleMaster(value)}
              disabled={disabled || updateSettings.isPending}
              label={t('autoReply.master.label')}
            />
          </section>

          <div className="ar-columns">
            <div className="ar-column">
              <section className="ar-card">
                <div className="ar-card-header">
                  <div className="ar-card-title">
                    <Hand size={20} />
                    <div>
                      <h2>{t('autoReply.welcome.title')}</h2>
                      <p>{t('autoReply.welcome.description')}</p>
                    </div>
                  </div>
                  <Switch
                    checked={form.welcomeEnabled}
                    onChange={value => setForm({ ...form, welcomeEnabled: value })}
                    disabled={disabled}
                    label={t('autoReply.welcome.title')}
                  />
                </div>
                <textarea
                  value={form.welcomeMessage ?? ''}
                  onChange={event => setForm({ ...form, welcomeMessage: event.target.value })}
                  placeholder={t('autoReply.welcome.placeholder')}
                  rows={4}
                  disabled={disabled}
                />
                <p className="ar-hint">{t('autoReply.variablesHint')}</p>
              </section>

              <section className="ar-card">
                <div className="ar-card-header">
                  <div className="ar-card-title">
                    <Clock size={20} />
                    <div>
                      <h2>{t('autoReply.away.title')}</h2>
                      <p>{t('autoReply.away.description')}</p>
                    </div>
                  </div>
                  <Switch
                    checked={form.awayEnabled}
                    onChange={value => setForm({ ...form, awayEnabled: value })}
                    disabled={disabled}
                    label={t('autoReply.away.title')}
                  />
                </div>
                <textarea
                  value={form.awayMessage ?? ''}
                  onChange={event => setForm({ ...form, awayMessage: event.target.value })}
                  placeholder={t('autoReply.away.placeholder')}
                  rows={3}
                  disabled={disabled}
                />

                <div className="ar-inline-fields">
                  <label className="ar-field">
                    <span>{t('autoReply.away.timezone')}</span>
                    <select
                      value={form.timezone}
                      onChange={event => setForm({ ...form, timezone: event.target.value })}
                      disabled={disabled}
                    >
                      {timezones.map(zone => (
                        <option key={zone} value={zone}>
                          {zone}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="ar-field">
                    <span>{t('autoReply.away.cooldown')}</span>
                    <input
                      type="number"
                      min={0}
                      max={10080}
                      value={form.awayCooldownMinutes}
                      onChange={event => setForm({ ...form, awayCooldownMinutes: Number(event.target.value) || 0 })}
                      disabled={disabled}
                    />
                  </label>
                </div>

                <div className="ar-hours" role="table" aria-label={t('autoReply.away.hours')}>
                  <div className="ar-hours-title">{t('autoReply.away.hours')}</div>
                  {form.businessHours.map((day, index) => (
                    <div className={`ar-hours-row ${day.open ? '' : 'closed'}`} role="row" key={DAY_KEYS[index]}>
                      <label className="ar-day">
                        <input
                          type="checkbox"
                          checked={day.open}
                          onChange={event => updateDay(index, { open: event.target.checked })}
                          disabled={disabled}
                        />
                        <span>{t(`autoReply.days.${DAY_KEYS[index]}`)}</span>
                      </label>
                      {day.open ? (
                        <div className="ar-hours-range">
                          <input
                            type="time"
                            value={day.start}
                            onChange={event => updateDay(index, { start: event.target.value })}
                            disabled={disabled}
                          />
                          <span>–</span>
                          <input
                            type="time"
                            value={day.end}
                            onChange={event => updateDay(index, { end: event.target.value })}
                            disabled={disabled}
                          />
                        </div>
                      ) : (
                        <span className="ar-closed-label">{t('autoReply.away.closed')}</span>
                      )}
                    </div>
                  ))}
                </div>
              </section>

              <section className="ar-card">
                <div className="ar-card-header">
                  <div className="ar-card-title">
                    <Sparkles size={20} />
                    <div>
                      <h2>{t('autoReply.ai.title')}</h2>
                      <p>{t('autoReply.ai.description')}</p>
                    </div>
                  </div>
                  <Switch
                    checked={form.aiEnabled}
                    onChange={value => setForm({ ...form, aiEnabled: value })}
                    disabled={disabled}
                    label={t('autoReply.ai.title')}
                  />
                </div>
                <label className="ar-field">
                  <span>{t('autoReply.ai.businessInfo')}</span>
                  <textarea
                    value={form.businessInfo ?? ''}
                    onChange={event => setForm({ ...form, businessInfo: event.target.value })}
                    placeholder={t('autoReply.ai.businessInfoPlaceholder')}
                    rows={6}
                    disabled={disabled}
                  />
                </label>
                <label className="ar-field">
                  <span>{t('autoReply.ai.catalogUrl')}</span>
                  <input
                    value={form.catalogUrl ?? ''}
                    onChange={event => setForm({ ...form, catalogUrl: event.target.value })}
                    placeholder="https://cp-online-zzox.vercel.app/api/products"
                    disabled={disabled}
                  />
                  <small>{t('autoReply.ai.catalogUrlHint')}</small>
                </label>
                <label className="ar-field">
                  <span>{t('autoReply.ai.productLinkBase')}</span>
                  <input
                    value={form.productLinkBase ?? ''}
                    onChange={event => setForm({ ...form, productLinkBase: event.target.value })}
                    placeholder="https://captivatinghometrade.com/products/"
                    disabled={disabled}
                  />
                  <small>{t('autoReply.ai.productLinkBaseHint')}</small>
                </label>
              </section>

              <section className="ar-card ar-card-row">
                <div className="ar-card-title">
                  <div>
                    <h2>{t('autoReply.groups.title')}</h2>
                    <p>{t('autoReply.groups.description')}</p>
                  </div>
                </div>
                <Switch
                  checked={form.ignoreGroups}
                  onChange={value => setForm({ ...form, ignoreGroups: value })}
                  disabled={disabled}
                  label={t('autoReply.groups.title')}
                />
              </section>

              {canWrite && (
                <div className={`ar-save-bar ${isDirty ? 'dirty' : ''}`}>
                  <span>{isDirty ? t('autoReply.unsaved') : t('autoReply.allSaved')}</span>
                  <button
                    className="btn-secondary"
                    onClick={() => settings && setForm(toSettingsForm(settings))}
                    disabled={!isDirty || updateSettings.isPending}
                  >
                    {t('common.cancel')}
                  </button>
                  <button
                    className="ar-btn-primary"
                    onClick={saveSettingsForm}
                    disabled={!isDirty || updateSettings.isPending}
                  >
                    {updateSettings.isPending ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                    {t('common.save')}
                  </button>
                </div>
              )}
            </div>

            <div className="ar-column">
              <section className="ar-card">
                <div className="ar-card-header">
                  <div className="ar-card-title">
                    <MessageSquareReply size={20} />
                    <div>
                      <h2>{t('autoReply.rules.title')}</h2>
                      <p>{t('autoReply.rules.description')}</p>
                    </div>
                  </div>
                  {canWrite && (
                    <button className="ar-btn-primary" onClick={() => setRuleForm({ ...emptyRule })}>
                      <Plus size={16} />
                      {t('autoReply.rules.add')}
                    </button>
                  )}
                </div>

                {loadingRules ? (
                  <div className="ar-center small">
                    <Loader2 className="animate-spin" size={22} />
                  </div>
                ) : rules.length === 0 ? (
                  <div className="ar-empty small">
                    <MessageSquareReply size={36} strokeWidth={1} />
                    <p>{t('autoReply.rules.empty')}</p>
                  </div>
                ) : (
                  <ul className="ar-rule-list">
                    {rules.map(rule => (
                      <li key={rule.id} className={`ar-rule ${rule.enabled ? '' : 'off'}`}>
                        <div className="ar-rule-main">
                          <div className="ar-rule-head">
                            <strong>{rule.name}</strong>
                            <span className="ar-badge">{t(`autoReply.matchTypes.${rule.matchType}`)}</span>
                          </div>
                          <div className="ar-keywords">
                            {rule.keywords.map(keyword => (
                              <span key={keyword} className="ar-chip">
                                {keyword}
                              </span>
                            ))}
                          </div>
                          <p className="ar-rule-reply">{rule.reply}</p>
                        </div>
                        <div className="ar-rule-actions">
                          <Switch
                            checked={rule.enabled}
                            onChange={value => void toggleRule(rule, value)}
                            disabled={disabled}
                            label={t('common.enabled')}
                          />
                          {canWrite && (
                            <>
                              <button
                                className="btn-icon"
                                title={t('common.edit')}
                                onClick={() =>
                                  setRuleForm({
                                    id: rule.id,
                                    name: rule.name,
                                    matchType: rule.matchType,
                                    keywords: rule.keywords.join(', '),
                                    reply: rule.reply,
                                    priority: rule.priority,
                                    enabled: rule.enabled,
                                  })
                                }
                              >
                                <Pencil size={16} />
                              </button>
                              <button
                                className="btn-icon"
                                title={t('common.delete')}
                                onClick={() => setDeleteTarget(rule)}
                              >
                                <Trash2 size={16} />
                              </button>
                            </>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="ar-card">
                <div className="ar-card-title">
                  <FlaskConical size={20} />
                  <div>
                    <h2>{t('autoReply.test.title')}</h2>
                    <p>{t('autoReply.test.description')}</p>
                  </div>
                </div>
                <div className="ar-test-row">
                  <input
                    value={testText}
                    onChange={event => setTestText(event.target.value)}
                    onKeyDown={event => event.key === 'Enter' && void runTest()}
                    placeholder={t('autoReply.test.placeholder')}
                  />
                  <button
                    className="ar-btn-primary"
                    onClick={() => void runTest()}
                    disabled={testing || !testText.trim()}
                  >
                    {testing ? <Loader2 size={16} className="animate-spin" /> : <FlaskConical size={16} />}
                    {t('autoReply.test.run')}
                  </button>
                </div>
                {testResult && (
                  <div className="ar-test-result">
                    <span className={`ar-badge ${testResult.isOpen ? 'open' : 'closed'}`}>
                      {t(testResult.isOpen ? 'autoReply.test.open' : 'autoReply.test.closedNow')}
                    </span>
                    {testResult.ruleName ? (
                      <>
                        <p>{t('autoReply.test.matched', { name: testResult.ruleName })}</p>
                        <pre>{testResult.reply}</pre>
                      </>
                    ) : testResult.aiReply ? (
                      <>
                        <p>
                          {t('autoReply.test.aiAnswer')}
                          {testResult.aiHandoff && ` ${t('autoReply.test.aiHandoff')}`}
                        </p>
                        <pre>{testResult.aiReply}</pre>
                      </>
                    ) : (
                      <>
                        <p>{t('autoReply.test.noMatch')}</p>
                        {testResult.aiError && (
                          <p className="ar-hint">{t('autoReply.test.aiError', { message: testResult.aiError })}</p>
                        )}
                      </>
                    )}
                  </div>
                )}
              </section>
            </div>
          </div>
        </div>
      )}

      {ruleForm && (
        <div className="modal-overlay" onClick={() => setRuleForm(null)}>
          <div className="modal ar-modal" onClick={event => event.stopPropagation()}>
            <div className="modal-header">
              <h2>{t(ruleForm.id ? 'autoReply.rules.editTitle' : 'autoReply.rules.createTitle')}</h2>
              <button className="btn-icon" onClick={() => setRuleForm(null)}>
                <X size={20} />
              </button>
            </div>
            <div className="modal-body ar-rule-form">
              <label className="ar-field">
                <span>{t('common.name')}</span>
                <input
                  value={ruleForm.name}
                  onChange={event => setRuleForm({ ...ruleForm, name: event.target.value })}
                  placeholder={t('autoReply.rules.namePlaceholder')}
                  autoFocus
                />
              </label>
              <label className="ar-field">
                <span>{t('autoReply.rules.keywords')}</span>
                <input
                  value={ruleForm.keywords}
                  onChange={event => setRuleForm({ ...ruleForm, keywords: event.target.value })}
                  placeholder={t('autoReply.rules.keywordsPlaceholder')}
                />
                <small>{t('autoReply.rules.keywordsHint')}</small>
              </label>
              <div className="ar-inline-fields">
                <label className="ar-field">
                  <span>{t('autoReply.rules.matchType')}</span>
                  <select
                    value={ruleForm.matchType}
                    onChange={event =>
                      setRuleForm({ ...ruleForm, matchType: event.target.value as AutoReplyMatchType })
                    }
                  >
                    {MATCH_TYPES.map(type => (
                      <option key={type} value={type}>
                        {t(`autoReply.matchTypes.${type}`)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="ar-field">
                  <span>{t('autoReply.rules.priority')}</span>
                  <input
                    type="number"
                    min={0}
                    value={ruleForm.priority}
                    onChange={event => setRuleForm({ ...ruleForm, priority: Number(event.target.value) })}
                  />
                </label>
              </div>
              <small className="ar-hint">{t(`autoReply.matchTypeHints.${ruleForm.matchType}`)}</small>
              <label className="ar-field">
                <span>{t('autoReply.rules.reply')}</span>
                <textarea
                  value={ruleForm.reply}
                  onChange={event => setRuleForm({ ...ruleForm, reply: event.target.value })}
                  placeholder={t('autoReply.rules.replyPlaceholder')}
                  rows={6}
                />
                <small>{t('autoReply.variablesHint')}</small>
              </label>
            </div>
            <div className="modal-footer">
              <button className="btn-secondary" onClick={() => setRuleForm(null)}>
                {t('common.cancel')}
              </button>
              <button
                className="ar-btn-primary"
                onClick={() => void handleSaveRule()}
                disabled={!ruleFormValid || saveRule.isPending}
              >
                {saveRule.isPending ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                {t('common.save')}
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="modal-overlay" onClick={() => setDeleteTarget(null)}>
          <div className="modal modal-sm" onClick={event => event.stopPropagation()}>
            <div className="modal-header">
              <h2>{t('autoReply.rules.deleteTitle')}</h2>
              <button className="btn-icon" onClick={() => setDeleteTarget(null)}>
                <X size={20} />
              </button>
            </div>
            <div className="modal-body">
              <p>{t('autoReply.rules.deleteConfirm', { name: deleteTarget.name })}</p>
            </div>
            <div className="modal-footer">
              <button className="btn-secondary" onClick={() => setDeleteTarget(null)}>
                {t('common.cancel')}
              </button>
              <button className="ar-btn-danger" onClick={() => void handleDeleteRule()} disabled={deleteRule.isPending}>
                {deleteRule.isPending ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}
                {t('common.delete')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
