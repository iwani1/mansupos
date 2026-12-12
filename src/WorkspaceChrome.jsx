import React, { useState } from 'react';
import { ArrowRight, Bell, ChevronDown, ChevronRight, CircleHelp, Download, LockKeyhole, LogOut, PanelLeftClose, PanelLeftOpen, Plus, RotateCw, Command, Search, ShieldCheck, Store, WifiOff, X } from 'lucide-react';
import { Badge, IconButton } from './components.jsx';

// App shell (design-system/mansutrendz-pos/MASTER.md, "Navigation & shell").
// Structure follows two 21st.dev references, rebuilt here in plain React and
// the project's own tokens (no new dependencies):
//   - wensity/sidebar: header row with collapse toggle, grouped sections,
//     icon rail with tooltips, account footer.
//   - navedux/illos-notifications-popover: bell trigger, header with count,
//     icon-tile rows, honest empty state, focus returned to the trigger.
// Every destination, role filter and action is the same as before.

const groups = ['Workspace', 'Catalogue', 'Operations', 'Administration'];
const initialsOf = name => name.split(' ').map(part => part[0]).slice(0, 2).join('');

export function WorkspaceSidebar({ allowed, page, navigate, open, onClose, drawerRef, collapsed, onToggleCollapsed, config, user, sales, isDemo, installPrompt, installed, installApp, setHelp, profile, setProfile, setPasswordOpen, logout }) {
  const [closedGroups, setClosedGroups] = useState([]);
  const start = allowed.some(item => item.id === 'overview') ? 'overview' : 'register';
  const initials = initialsOf(user.name);
  const platform = Boolean(config?.platformShop);
  const reviewNeeded = sales.some(sale => ['needs_reconciliation', 'creating'].includes(sale.status));
  return <aside id="workspace-nav" ref={drawerRef} className={`sidebar ds ${open ? 'open' : ''}`} aria-label="Workspace navigation">
    <div className="sidebar-head">
      <a className="app-brand" href="#" onClick={event => { event.preventDefault(); navigate(start); }} title={`${platform ? config.businessName : 'MansutRENDZGH'} home`}>
        <span className="brand-mark" aria-hidden="true">{platform ? (config.businessName || 'M').slice(0, 1).toUpperCase() : 'M'}</span>
        <span className="rail-brand">{platform ? <><strong>{config.businessName}</strong><small>Mansu POS</small></> : <><strong>MANSU<span>TRENDZGH</span></strong><small>Retail POS</small></>}</span>
      </a>
      <button className="sidebar-collapse" type="button" onClick={onToggleCollapsed} aria-label={collapsed ? 'Expand navigation' : 'Main menu · Collapse navigation'} aria-expanded={!collapsed} title={collapsed ? 'Expand navigation' : 'Collapse navigation'}>{collapsed ? <PanelLeftOpen size={18} aria-hidden="true" /> : <PanelLeftClose size={18} aria-hidden="true" />}</button>
      <button className="sidebar-close" type="button" onClick={onClose} aria-label="Close navigation" title="Close navigation"><X size={18} aria-hidden="true" /></button>
    </div>
    <button type="button" className="store-selector" onClick={() => navigate('connection')} title="Store settings and connection">
      <span className="store-icon" aria-hidden="true"><Store size={16} /></span>
      <span><strong>Main store</strong><small>{isDemo ? 'Practice workspace' : config.liveReadOnly ? 'Catalogue · read-only' : `${config.mode} workspace`}</small></span>
      <ChevronRight size={16} aria-hidden="true" />
    </button>
    <button type="button" className="sidebar-primary-action" onClick={() => navigate('register')} title="Open point of sale">
      <Plus size={18} aria-hidden="true" />
      <span>{config.writesEnabled ? 'New sale' : 'Open register'}</span>
      <kbd>F2</kbd>
    </button>
    <nav aria-label="Main navigation">{groups.map(group => {
      const links = allowed.filter(item => item.group === group);
      const expanded = !closedGroups.includes(group);
      const groupId = `nav-group-${group.toLowerCase()}`;
      return links.length ? <div className="nav-group" key={group}>
        <button type="button" className="nav-section-label" aria-expanded={expanded} aria-controls={groupId} aria-label={`${group} · ${expanded ? 'Collapse' : 'Expand'} section`} title={group} onClick={() => setClosedGroups(previous => expanded ? [...previous, group] : previous.filter(name => name !== group))}>
          <span className="nav-group-short" aria-hidden="true" />
          <span>{group}</span>
          <ChevronDown className="nav-group-chevron" size={14} aria-hidden="true" />
        </button>
        <div id={groupId} hidden={!expanded}>{links.map(item => <button key={item.id} type="button" className={`nav-item ${page === item.id ? 'active' : ''}`} onClick={() => navigate(item.id)} aria-label={item.label} aria-current={page === item.id ? 'page' : undefined} title={item.label} data-nav={item.id}>
          <item.icon size={18} strokeWidth={1.8} aria-hidden="true" />
          <span className="nav-full-label">{item.label}</span>
          <span className="nav-short-label">{item.short}</span>
          {item.id === 'sales' && reviewNeeded && <span className="nav-alert"><span aria-hidden="true">!</span><span className="sr-only">Sales need review</span></span>}
        </button>)}</div>
      </div> : null;
    })}</nav>
    <div className="sidebar-bottom">
      {installPrompt && !installed && <button type="button" className="nav-item install-nav" onClick={installApp} title="Install this app"><Download size={18} aria-hidden="true" /><span className="nav-full-label">Install app</span><span className="nav-short-label">Install</span></button>}
      <button type="button" className="nav-item help-nav" onClick={() => setHelp(true)} title="Help & shortcuts"><CircleHelp size={18} aria-hidden="true" /><span className="nav-full-label">Help & shortcuts</span><span className="nav-short-label">Help</span><kbd>?</kbd></button>
      <div className="sidebar-profile">
        <button type="button" onClick={() => setProfile(!profile)} aria-expanded={profile}>
          <span className="avatar">{initials}</span>
          <span><strong>{user.name}</strong><small className="capitalize">{user.role} account</small></span>
          <span className="sr-only">Account menu</span>
          <ChevronDown size={16} aria-hidden="true" />
        </button>
        {profile && <div className="profile-menu">
          <button type="button" onClick={() => navigate('connection')}><Store size={16} aria-hidden="true" />Workspace details</button>
          {!isDemo && <button type="button" onClick={() => { setPasswordOpen(true); setProfile(false); }}><LockKeyhole size={16} aria-hidden="true" />Change password</button>}
          <button type="button" onClick={logout}><LogOut size={16} aria-hidden="true" />{isDemo ? 'Reset demo session' : 'Sign out'}</button>
        </div>}
      </div>
    </div>
  </aside>;
}

export function WorkspaceHeader({ currentNav, onOpenMenu, open, onSearch, onCommand, badgeTone, badgeLabel, badgeReason, onBadgeClick, isDemo, config, user, sales, catalog, installPrompt, installed, installApp, onHelp, alertsOpen, setAlertsOpen, accountMenu, setAccountMenu, onNavigate, onPassword, logout }) {
  const review = sales.filter(sale => ['needs_reconciliation', 'creating'].includes(sale.status)).length;
  // Same rule as the header badge: a reload still running after a quiet spell
  // is not a problem, so it is not an alert either.
  const catalogueUpdating = Boolean((catalog?.stale || catalog?.behind) && catalog?.refreshing && !catalog?.refreshFailed);
  const catalogueIssue = !catalogueUpdating && Boolean(catalog?.stale || catalog?.error || (config.mode !== 'demo' && catalog?.complete === false));
  const alertCount = review + Number(catalogueIssue);
  const initials = initialsOf(user.name);
  const onRegister = !currentNav || currentNav.id === 'register';
  return <header className="topbar ds">
    <div className="breadcrumb">
      <IconButton icon={PanelLeftOpen} label="Open navigation" className="mobile-menu" aria-expanded={open} aria-controls="workspace-nav" onClick={onOpenMenu} />
      <span className="topbar-wordmark">MANSU<span>TRENDZGH</span></span>
      <span className="topbar-prefix">{currentNav?.group || 'Workspace'}</span>
      <ChevronRight className="breadcrumb-chevron" size={14} aria-hidden="true" />
      <strong aria-current="page">{currentNav?.label || 'Point of sale'}</strong>
    </div>
    <div className="topbar-right">
      <button type="button" className="topbar-command" onClick={onCommand} aria-keyshortcuts="Control+K" title="Find a page · Ctrl+K">
        <Command size={16} aria-hidden="true" /><span>Find a page</span><kbd aria-hidden="true">Ctrl K</kbd>
      </button>
      {/* The register has its own product search; a second one in the bar only competes with it. */}
      {!onRegister && <button type="button" className="topbar-search" onClick={onSearch} title="Search the product catalogue"><Search size={16} aria-hidden="true" /><span>Search products</span><kbd aria-hidden="true">/</kbd></button>}
      <span className="topbar-date"><time dateTime={new Date().toISOString()}>{new Intl.DateTimeFormat('en-GB', { day:'numeric', month:'short', year:'numeric', timeZone:'Africa/Accra' }).format(new Date())}</time></span>
      {onBadgeClick ? <button type="button" className="topbar-status" onClick={onBadgeClick} title={badgeReason} aria-label={`${badgeLabel}. ${badgeReason} Select to check again.`}><Badge tone={badgeTone} dot>{badgeLabel}</Badge></button> : <Badge tone={badgeTone} dot>{badgeLabel}</Badge>}
      <div className="topbar-popover-area">
        <IconButton icon={Bell} label={alertCount ? `View operational alerts (${alertCount})` : 'View operational alerts'} className="topbar-alerts" aria-expanded={alertsOpen} onClick={() => { setAlertsOpen(!alertsOpen); setAccountMenu(false); }} />
        <span className={`notification-count ${alertCount ? 'has-alerts' : ''}`} aria-hidden="true">{alertCount || ''}</span>
        {alertsOpen && <div className="topbar-popover alerts-popover" role="region" aria-label="Operational alerts">
          <div className="popover-head"><h2>Alerts</h2>{alertCount > 0 && <span className="popover-count">{alertCount}</span>}</div>
          {review > 0 && <button type="button" className="popover-row" onClick={() => onNavigate('orders')}><span className="alert-icon" aria-hidden="true"><ShieldCheck size={16} /></span><span><strong>{review} loaded POS {review === 1 ? 'order needs' : 'orders need'} review</strong><small>Reconcile the existing order before another attempt.</small></span><ArrowRight size={16} aria-hidden="true" /></button>}
          {catalogueIssue && <button type="button" className="popover-row" onClick={() => onNavigate('inventory')}><span className="alert-icon" aria-hidden="true"><WifiOff size={16} /></span><span><strong>Catalogue stock needs review</strong><small>The loaded snapshot is stale or incomplete. Verify before relying on quantities.</small></span><ArrowRight size={16} aria-hidden="true" /></button>}
          {!alertCount && <p className="popover-empty">No issues flagged in the currently loaded POS records. This is not a full store audit.</p>}
          <button type="button" className="popover-link" onClick={() => onNavigate('orders')}>View POS orders <ArrowRight size={14} aria-hidden="true" /></button>
        </div>}
      </div>
      {installPrompt && !installed && <IconButton icon={Download} label="Install this app" className="topbar-install" onClick={installApp} />}
      <div className="topbar-popover-area account-area">
        <button type="button" className="topbar-account" aria-label={`${initials} · Account menu for ${user.name}`} aria-expanded={accountMenu} title="Account" onClick={() => { setAccountMenu(!accountMenu); setAlertsOpen(false); }}><span className="avatar top-avatar">{initials}</span><ChevronDown size={14} aria-hidden="true" /></button>
        {accountMenu && <div className="topbar-popover account-popover" role="region" aria-label="Account actions">
          <div className="account-summary"><span className="avatar" aria-hidden="true">{initials}</span><span><strong>{user.name}</strong><small className="capitalize">{user.role} · {isDemo ? 'Demo' : config.liveReadOnly ? 'Read-only' : config.mode}</small></span></div>
          <button type="button" onClick={() => onNavigate('connection')}><Store size={16} aria-hidden="true" />Store settings</button>
          {!isDemo && <button type="button" onClick={onPassword}><LockKeyhole size={16} aria-hidden="true" />Change password</button>}
          <button type="button" onClick={() => { setAccountMenu(false); onHelp(); }}><CircleHelp size={16} aria-hidden="true" />Help & shortcuts</button>
          {/* The installed window has no browser reload button, so the app offers one. It lives here, a deliberate
              second click away, because reloading clears an unsaved cart. */}
          <button type="button" aria-label="Refresh app" onClick={() => window.location.reload()}><RotateCw size={16} aria-hidden="true" /><span>Refresh app<small>Reloads this window. Hold the sale first.</small></span></button>
          <div className="popover-divider" role="separator" />
          <button type="button" onClick={logout}><LogOut size={16} aria-hidden="true" />{isDemo ? 'Reset demo session' : 'Sign out'}</button>
        </div>}
      </div>
    </div>
  </header>;
}
