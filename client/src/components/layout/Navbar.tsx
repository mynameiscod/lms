import React, { useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import NotificationBell from '../NotificationBell';
import './Navbar.css';

interface NavbarProps {
  onHamburgerClick?: () => void;
}

const Navbar: React.FC<NavbarProps> = ({ onHamburgerClick }) => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  /**
   * The profile menu is a native <details>, which only closes when its own button is clicked again
   * (reported 2026-12-09). It now also closes on a click anywhere else, on Escape, and when the page changes.
   */
  const menuRef = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = () => { if (menuRef.current?.open) menuRef.current.open = false; };
    const onPointer = (e: PointerEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) close(); };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !menuRef.current?.open) return;
      close();
      menuRef.current.querySelector('summary')?.focus();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onPointer); document.removeEventListener('keydown', onKey); };
  }, []);
  useEffect(() => { if (menuRef.current) menuRef.current.open = false; }, [pathname]);

  const handleLogout = () => {
    if (menuRef.current) menuRef.current.open = false;
    logout();
    navigate('/login');
  };

  return (
    <nav className="app-navbar">
      <div className="app-navbar-container">
        <div className="app-navbar-left">
          <button className="app-navbar-hamburger" onClick={onHamburgerClick} aria-label="Toggle navigation">
            <i className="bi bi-list" aria-hidden="true" />
          </button>
          <label className="app-navbar-search" aria-label="Search">
            <i className="bi bi-search" aria-hidden="true" />
            <input type="search" placeholder="Search anything..." />
            <span className="search-shortcut">⌘ K</span>
          </label>
        </div>

        <div className="app-navbar-user">
          {user ? (
            <>
              <NotificationBell />
              <details className="user-menu" ref={menuRef}>
                <summary className="user-menu-summary">
                  {user.profilePicture ? (
                    <img src={user.profilePicture} alt={user.firstName} className="user-avatar-img" />
                  ) : (
                    <span className="user-avatar">
                      {(user.firstName?.[0] || '').toUpperCase()}{(user.lastName?.[0] || '').toUpperCase()}
                    </span>
                  )}
                  <span className="user-meta">
                    <span className="user-name">{user.firstName} {user.lastName}</span>
                    <span className="user-role">{user.customRoleName || (user.role === 'STUDENT' ? 'Student' : user.role === 'ADMIN' ? 'Admin' : user.role === 'INSTRUCTOR' ? 'Instructor' : user.role)}</span>
                  </span>
                  <i className="bi bi-chevron-down user-menu-chevron" aria-hidden="true" />
                </summary>
                <div className="user-menu-popover">
                  <Link to="/profile" onClick={() => { if (menuRef.current) menuRef.current.open = false; }}><i className="bi bi-person" aria-hidden="true" /> Profile</Link>
                  <button type="button" onClick={handleLogout}><i className="bi bi-box-arrow-right" aria-hidden="true" /> Logout</button>
                </div>
              </details>
            </>
          ) : (
            <Link to="/login" className="app-login-link">Login</Link>
          )}
        </div>
      </div>
    </nav>
  );
};

export default Navbar;