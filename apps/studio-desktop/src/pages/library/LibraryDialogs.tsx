/**
 * Dialogs for the Unified Mod Library: delete/trash confirmation, recycle bin,
 * ignore list, folder rename, custom groups, and cover lightbox.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Input,
  Spinner,
} from '@fluentui/react-components';
import type { EcosystemId } from '../../ecosystems/types';
import type { LibraryGroup, LibraryTrashItem } from '../../rpc/schema';
import { modLogicalKey } from './libraryModInfo';
import type { LibraryItem } from './libraryTypes';

export interface LibraryDeleteDialogProps {
  ecosystem: EcosystemId;
  target: LibraryItem | null;
  onCancel: () => void;
  onConfirm: (permanent: boolean) => void;
}

export function LibraryDeleteDialog({
  ecosystem,
  target,
  onCancel,
  onConfirm,
}: LibraryDeleteDialogProps) {
  const { t } = useTranslation();
  const [stage, setStage] = useState<'trash' | 'permanent'>('trash');
  useEffect(() => {
    setStage('trash');
  }, [target]);
  const permanent = ecosystem !== 'eff' || stage === 'permanent';
  return (
    <Dialog
      open={target != null}
      onOpenChange={(_ev, d) => {
        if (!d.open) {
          onCancel();
        }
      }}
    >
      <DialogSurface>
        <DialogBody>
          <DialogTitle>
            {ecosystem === 'eff' && stage === 'trash'
              ? t('library.trashTitle', '移入回收站')
              : t('library.deleteTitle', '删除模组')}
          </DialogTitle>
          <DialogContent>
            {ecosystem === 'eff' ? (
              stage === 'trash' ? (
                <>
                  {t(
                    'library.trashConfirm',
                    '将把该模组文件夹移入 Studio 回收站（data/trash），之后可以恢复。',
                  )}
                  <br />
                  <strong>{target?.name}</strong>
                </>
              ) : (
                <>
                  {t('library.deleteConfirm', '彻底删除该模组文件夹？此操作无法撤销。')}
                  <br />
                  <strong>{target?.name}</strong>
                </>
              )
            ) : (
              t('library.deleteConfirmBody', '将永久删除 {{name}}，此操作不可撤销。', {
                name: target?.name ?? '',
              })
            )}
          </DialogContent>
          <DialogActions>
            {ecosystem === 'eff' && stage === 'permanent' ? (
              <Button appearance="secondary" onClick={() => setStage('trash')}>
                {t('common.back', '返回')}
              </Button>
            ) : (
              <Button appearance="secondary" onClick={onCancel}>
                {t('common.cancel', '取消')}
              </Button>
            )}
            {ecosystem === 'eff' && stage === 'trash' ? (
              <Button appearance="secondary" onClick={() => setStage('permanent')}>
                {t('library.deletePermanent', '彻底删除')}
              </Button>
            ) : null}
            <Button appearance="primary" onClick={() => onConfirm(permanent)}>
              {ecosystem === 'eff' && stage === 'trash'
                ? t('library.moveToTrash', '移入回收站')
                : t('library.deleteTitle', '删除模组')}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

export interface LibraryTrashDialogProps {
  open: boolean;
  items: LibraryTrashItem[];
  busy: boolean;
  onClose: () => void;
  onRefresh: () => void;
  onRestore: (id: string) => void;
  onPurge: (id?: string) => void;
}

export function LibraryTrashDialog({
  open,
  items,
  busy,
  onClose,
  onRefresh,
  onRestore,
  onPurge,
}: LibraryTrashDialogProps) {
  const { t } = useTranslation();
  useEffect(() => {
    if (open) {
      onRefresh();
    }
  }, [open, onRefresh]);
  return (
    <Dialog
      open={open}
      onOpenChange={(_ev, d) => {
        if (!d.open) {
          onClose();
        }
      }}
    >
      <DialogSurface style={{ maxWidth: 620 }}>
        <DialogBody>
          <DialogTitle>{t('library.trashDialogTitle', '回收站')}</DialogTitle>
          <DialogContent>
            {items.length === 0 ? (
              <div style={{ color: 'var(--studio-text-muted)', padding: '18px 0' }}>
                {t('library.trashEmpty', '回收站为空')}
              </div>
            ) : (
              <div style={{ display: 'grid', gap: 8, maxHeight: '50vh', overflow: 'auto' }}>
                {items.map((item) => (
                  <div
                    key={item.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '8px 10px',
                      border: '1px solid var(--studio-border)',
                      borderRadius: 8,
                    }}
                  >
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {item.folder_name}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--studio-text-muted)' }}>
                        {[
                          item.char_display,
                          typeof item.size_mb === 'number' ? `${item.size_mb.toFixed(1)} MB` : '',
                          item.deleted_at_iso ||
                            (item.deleted_at
                              ? new Date(item.deleted_at * 1000).toLocaleString()
                              : ''),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    </div>
                    <Button
                      size="small"
                      disabled={busy || item.available === false}
                      onClick={() => onRestore(item.id)}
                    >
                      {t('library.restore', '恢复')}
                    </Button>
                    <Button size="small" disabled={busy} onClick={() => onPurge(item.id)}>
                      {t('library.purge', '彻底删除')}
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </DialogContent>
          <DialogActions>
            {items.length > 0 ? (
              <Button
                appearance="secondary"
                disabled={busy}
                onClick={() => onPurge(undefined)}
              >
                {t('library.purgeAll', '清空回收站')}
              </Button>
            ) : null}
            <Button onClick={onClose}>{t('common.close', '关闭')}</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

export interface LibraryIgnoreDialogProps {
  open: boolean;
  patterns: string[];
  onClose: () => void;
  onAdd: (pattern: string) => Promise<void>;
  onRemove: (pattern: string) => Promise<void>;
}

export function LibraryIgnoreDialog({
  open,
  patterns,
  onClose,
  onAdd,
  onRemove,
}: LibraryIgnoreDialogProps) {
  const { t } = useTranslation();
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (open) {
      setValue('');
      setError('');
    }
  }, [open]);
  const submit = async () => {
    const pattern = value.trim();
    if (!pattern) {
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onAdd(pattern);
      setValue('');
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(_ev, d) => {
        if (!d.open) {
          onClose();
        }
      }}
    >
      <DialogSurface style={{ maxWidth: 520 }}>
        <DialogBody>
          <DialogTitle>{t('library.ignoreDialogTitle', '忽略名单（不再管理）')}</DialogTitle>
          <DialogContent style={{ display: 'grid', gap: 12 }}>
            <div style={{ fontSize: 12.5, color: 'var(--studio-text-muted)' }}>
              {t(
                'library.ignoreDialogHint',
                '命中以下名称或通配符（* / ?）的文件夹不会出现在模组库中，也不会被激活、归档、重命名或删除。',
              )}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <Input
                style={{ flex: 1, minWidth: 0 }}
                value={value}
                placeholder={t('library.ignorePatternPlaceholder', '文件夹名或通配符，例如 Tool*')}
                disabled={busy}
                onChange={(_, d) => setValue(d.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void submit();
                  }
                }}
              />
              <Button appearance="primary" disabled={busy || !value.trim()} onClick={() => void submit()}>
                {t('common.add', '添加')}
              </Button>
            </div>
            {error ? <div style={{ color: 'var(--colorPaletteRedForeground1)', fontSize: 12 }}>{error}</div> : null}
            <div style={{ display: 'grid', gap: 6, maxHeight: '40vh', overflow: 'auto' }}>
              {patterns.length === 0 ? (
                <div style={{ color: 'var(--studio-text-muted)', fontSize: 12.5 }}>
                  {t('library.ignoreEmpty', '当前没有忽略规则')}
                </div>
              ) : (
                patterns.map((pattern) => (
                  <div
                    key={pattern}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '5px 9px',
                      border: '1px solid var(--studio-border)',
                      borderRadius: 7,
                    }}
                  >
                    <code style={{ flex: 1, fontSize: 12.5 }}>{pattern}</code>
                    <Button
                      size="small"
                      appearance="subtle"
                      disabled={busy}
                      onClick={() => void onRemove(pattern)}
                    >
                      {t('common.remove', '移除')}
                    </Button>
                  </div>
                ))
              )}
            </div>
          </DialogContent>
          <DialogActions>
            <Button onClick={onClose}>{t('common.close', '关闭')}</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

export interface LibraryRenameDialogProps {
  target: LibraryItem | null;
  busy: boolean;
  onClose: () => void;
  onRename: (newName: string) => Promise<void>;
}

export function LibraryRenameDialog({
  target,
  busy,
  onClose,
  onRename,
}: LibraryRenameDialogProps) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    setName(target?.id ?? '');
    setError('');
  }, [target]);
  const clean = name.trim();
  const invalid =
    !clean ||
    clean === target?.id ||
    clean.startsWith('.') ||
    clean.endsWith('.') ||
    clean.endsWith(' ') ||
    /[<>:"/\\|?*]/.test(clean);
  const submit = async () => {
    if (invalid || !target) {
      return;
    }
    setError('');
    try {
      await onRename(clean);
      onClose();
    } catch (err) {
      setError(String(err));
    }
  };
  return (
    <Dialog
      open={target != null}
      onOpenChange={(_ev, d) => {
        if (!d.open && !busy) {
          onClose();
        }
      }}
    >
      <DialogSurface style={{ maxWidth: 480 }}>
        <DialogBody>
          <DialogTitle>{t('library.renameTitle', '重命名文件夹')}</DialogTitle>
          <DialogContent style={{ display: 'grid', gap: 12 }}>
            <div style={{ fontSize: 12.5, color: 'var(--studio-text-muted)' }}>
              {t('library.renameHint', '只修改磁盘上的模组文件夹名；显示名称仍由「编辑模组信息」管理。')}
            </div>
            <Input
              value={name}
              disabled={busy}
              autoFocus
              onChange={(_, d) => setName(d.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void submit();
                }
              }}
            />
            {target && clean && !invalid ? (
              <div style={{ fontSize: 12, color: 'var(--studio-text-muted)', wordBreak: 'break-all' }}>
                {t('library.renameTargetPreview', '新目录：{{path}}', {
                  path: target.path.replace(/[^/\\]+$/, clean),
                })}
              </div>
            ) : null}
            {error ? <div style={{ color: 'var(--colorPaletteRedForeground1)', fontSize: 12 }}>{error}</div> : null}
          </DialogContent>
          <DialogActions>
            <Button disabled={busy} onClick={onClose}>
              {t('common.cancel', '取消')}
            </Button>
            <Button appearance="primary" disabled={busy || invalid} onClick={() => void submit()}>
              {busy ? <Spinner size="extra-tiny" /> : t('common.save', '保存')}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

export interface LibraryNewGroupDialogProps {
  open: boolean;
  onClose: () => void;
  onCreate: (name: string) => Promise<void>;
}

export function LibraryNewGroupDialog({ open, onClose, onCreate }: LibraryNewGroupDialogProps) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (open) {
      setName('');
      setError('');
    }
  }, [open]);
  const submit = async () => {
    const clean = name.trim();
    if (!clean) {
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onCreate(clean);
      onClose();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(_ev, d) => {
        if (!d.open && !busy) {
          onClose();
        }
      }}
    >
      <DialogSurface style={{ maxWidth: 420 }}>
        <DialogBody>
          <DialogTitle>{t('library.newGroup', '新建分组')}</DialogTitle>
          <DialogContent style={{ display: 'grid', gap: 10 }}>
            <div style={{ fontSize: 12.5, color: 'var(--studio-text-muted)' }}>
              {t('library.newGroupHint', '请输入新分组名称')}
            </div>
            <Input
              autoFocus
              value={name}
              disabled={busy}
              placeholder={t('library.newGroupPlaceholder', '请输入新分组名称')}
              onChange={(_, d) => setName(d.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void submit();
                }
              }}
            />
            {error ? (
              <div style={{ color: 'var(--colorPaletteRedForeground1)', fontSize: 12 }}>{error}</div>
            ) : null}
          </DialogContent>
          <DialogActions>
            <Button disabled={busy} onClick={onClose}>
              {t('common.cancel', '取消')}
            </Button>
            <Button appearance="primary" disabled={busy || !name.trim()} onClick={() => void submit()}>
              {busy ? <Spinner size="extra-tiny" /> : t('library.newGroupCreate', '创建')}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

export interface LibraryGroupsDialogProps {
  open: boolean;
  groups: LibraryGroup[];
  mods?: LibraryItem[];
  target?: LibraryItem | null;
  targetKey?: string;
  onClose: () => void;
  onSave: (groups: LibraryGroup[]) => Promise<void>;
}

export function LibraryGroupsDialog({
  open,
  groups,
  mods = [],
  target,
  targetKey,
  onClose,
  onSave,
}: LibraryGroupsDialogProps) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<LibraryGroup[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [memberSearch, setMemberSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (open) {
      setDraft(groups.map((g) => ({ ...g, members: [...g.members] })));
      setExpandedId(null);
      setMemberSearch('');
      setError('');
    }
  }, [open, groups]);

  const toggleMemberKey = (groupId: string, key: string) => {
    setDraft((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) {
          return g;
        }
        const has = g.members.includes(key);
        return {
          ...g,
          members: has ? g.members.filter((m) => m !== key) : [...g.members, key],
        };
      }),
    );
  };

  const save = async () => {
    const cleaned = draft
      .map((g) => ({ ...g, name: g.name.trim() }))
      .filter((g) => g.name);
    setBusy(true);
    setError('');
    try {
      await onSave(cleaned);
      onClose();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  };

  const assignedElsewhere = new Set<string>();
  for (const g of draft) {
    for (const m of g.members) assignedElsewhere.add(m);
  }
  const q = memberSearch.trim().toLowerCase();

  return (
    <Dialog
      open={open}
      onOpenChange={(_ev, d) => {
        if (!d.open && !busy) {
          onClose();
        }
      }}
    >
      <DialogSurface style={{ maxWidth: 620 }}>
        <DialogBody>
          <DialogTitle>
            {target
              ? t('library.groupsAssignTitle', '模组分组：{{name}}', { name: target.name })
              : t('library.manageGroups', '管理分组')}
          </DialogTitle>
          <DialogContent style={{ display: 'grid', gap: 12 }}>
            {draft.length === 0 ? (
              <div style={{ color: 'var(--studio-text-muted)', fontSize: 12.5 }}>
                {t('library.groupsEmpty', '还没有自定义分组')}
              </div>
            ) : (
              <div style={{ display: 'grid', gap: 8, maxHeight: '56vh', overflow: 'auto' }}>
                {draft.map((group) => (
                  <div
                    key={group.id}
                    style={{
                      display: 'grid',
                      gap: 8,
                      padding: '6px 9px',
                      border: '1px solid var(--studio-border)',
                      borderRadius: 8,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Input
                        style={{ flex: 1, minWidth: 0 }}
                        value={group.name}
                        disabled={busy}
                        onChange={(_, d) =>
                          setDraft((prev) =>
                            prev.map((g) => (g.id === group.id ? { ...g, name: d.value } : g)),
                          )
                        }
                      />
                      {targetKey ? (
                        <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12 }}>
                          <input
                            type="checkbox"
                            checked={group.members.includes(targetKey)}
                            onChange={() => toggleMemberKey(group.id, targetKey)}
                          />
                          {t('library.groupInclude', '包含此模组')}
                        </label>
                      ) : (
                        <>
                          <span style={{ fontSize: 12, color: 'var(--studio-text-muted)' }}>
                            {t('library.groupMemberCount', '{{count}} 个模组', {
                              count: group.members.length,
                            })}
                          </span>
                          <Button
                            size="small"
                            disabled={busy}
                            onClick={() => {
                              setMemberSearch('');
                              setExpandedId((cur) => (cur === group.id ? null : group.id));
                            }}
                          >
                            {t('library.groupMembers', '成员')}
                          </Button>
                        </>
                      )}
                      <Button
                        size="small"
                        appearance="subtle"
                        disabled={busy}
                        onClick={() => {
                          setDraft((prev) => prev.filter((g) => g.id !== group.id));
                          if (expandedId === group.id) setExpandedId(null);
                        }}
                      >
                        {t('library.deleteGroup', '删除分组')}
                      </Button>
                    </div>
                    {!targetKey && expandedId === group.id ? (
                      <div
                        style={{
                          display: 'grid',
                          gap: 6,
                          padding: '6px 8px',
                          borderTop: '1px solid var(--studio-border)',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontSize: 12, color: 'var(--studio-text-muted)' }}>
                            {t('library.groupMembersHint', '勾选未分组的模组移入此分组')}
                          </span>
                          <Input
                            size="small"
                            style={{ flex: 1, minWidth: 0 }}
                            value={memberSearch}
                            placeholder={t('library.groupMemberSearch', '搜索模组…')}
                            disabled={busy}
                            onChange={(_, d) => setMemberSearch(d.value)}
                          />
                        </div>
                        {(() => {
                          const candidates = mods.filter((m) => {
                            const key = modLogicalKey(m);
                            const inGroup = group.members.includes(key);
                            if (!inGroup && assignedElsewhere.has(key)) return false;
                            if (q && !`${m.name} ${m.charDisplay}`.toLowerCase().includes(q)) return false;
                            return true;
                          });
                          if (candidates.length === 0) {
                            return (
                              <div style={{ fontSize: 12, color: 'var(--studio-text-muted)' }}>
                                {t('library.groupMembersEmpty', '暂无可移入的未分组模组')}
                              </div>
                            );
                          }
                          return (
                            <div style={{ display: 'grid', gap: 2, maxHeight: 220, overflow: 'auto' }}>
                              {candidates.map((m) => {
                                const key = modLogicalKey(m);
                                const checked = group.members.includes(key);
                                return (
                                  <label
                                    key={`${m.ecosystem}:${m.id}:${m.inActiveDir ? 'mods' : 'library'}`}
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: 6,
                                      fontSize: 12,
                                      padding: '2px 4px',
                                    }}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => toggleMemberKey(group.id, key)}
                                    />
                                    <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                      {m.name}
                                    </span>
                                    <span style={{ color: 'var(--studio-text-muted)' }}>
                                      {m.charDisplay}
                                    </span>
                                  </label>
                                );
                              })}
                            </div>
                          );
                        })()}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
            {error ? <div style={{ color: 'var(--colorPaletteRedForeground1)', fontSize: 12 }}>{error}</div> : null}
          </DialogContent>
          <DialogActions>
            <Button disabled={busy} onClick={onClose}>
              {t('common.cancel', '取消')}
            </Button>
            <Button appearance="primary" disabled={busy} onClick={() => void save()}>
              {busy ? <Spinner size="extra-tiny" /> : t('common.save', '保存')}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

export interface LibraryLightboxDialogProps {
  lightbox: { title: string; url: string } | null;
  onClose: () => void;
}

export function LibraryLightboxDialog({ lightbox, onClose }: LibraryLightboxDialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog
      open={lightbox != null}
      onOpenChange={(_ev, d) => {
        if (!d.open) {
          onClose();
        }
      }}
    >
      <DialogSurface style={{ maxWidth: 880, width: '90vw' }}>
        <DialogBody>
          <DialogTitle>{lightbox?.title}</DialogTitle>
          <DialogContent style={{ textAlign: 'center' }}>
            {lightbox ? (
              <img
                src={lightbox.url}
                alt={lightbox.title}
                style={{ maxWidth: '100%', maxHeight: '72vh', borderRadius: 10 }}
              />
            ) : null}
          </DialogContent>
          <DialogActions>
            <Button onClick={onClose}>{t('common.close', '关闭')}</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

export interface LibraryCoverBatchDialogProps {
  open: boolean;
  count: number;
  totalCount: number;
  onCancel: () => void;
  onConfirm: (mode: 'missing' | 'all') => void;
}

export function LibraryCoverBatchDialog({
  open,
  count,
  totalCount,
  onCancel,
  onConfirm,
}: LibraryCoverBatchDialogProps) {
  const { t } = useTranslation();
  const hasMissing = count > 0;
  return (
    <Dialog
      open={open}
      onOpenChange={(_ev, d) => {
        if (!d.open) {
          onCancel();
        }
      }}
    >
      <DialogSurface>
        <DialogBody>
          <DialogTitle>{t('library.coverBatchTitle', '批量生成封面')}</DialogTitle>
          <DialogContent>
            {hasMissing
              ? t(
                  'library.coverBatchDesc',
                  '将跳转到 3D 查看器，为 {{count}} 个无封面模组逐个渲染并以静止姿势截取 4:3 封面，写入各自模组目录的 preview.jpg。每个模组约需 5-15 秒，期间可随时取消。',
                  { count },
                )
              : t(
                  'library.coverBatchAllDesc',
                  '当前所有模组均已有封面。是否跳转到 3D 查看器，重新截取全部 {{total}} 个模组的 4:3 封面并覆盖 preview.jpg？',
                  { total: totalCount },
                )}
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onCancel}>
              {t('common.cancel', '取消')}
            </Button>
            {hasMissing && totalCount > count ? (
              <Button appearance="secondary" onClick={() => onConfirm('all')}>
                {t('library.coverBatchRegenAll', '重截全部 ({{total}})', { total: totalCount })}
              </Button>
            ) : null}
            <Button appearance="primary" onClick={() => onConfirm(hasMissing ? 'missing' : 'all')}>
              {hasMissing
                ? t('library.coverBatchStart', '开始生成')
                : t('library.coverBatchRegenStart', '重新截取全部')}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
