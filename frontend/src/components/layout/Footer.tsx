import { Link } from 'react-router-dom';
import { Phone, Mail, MapPin, ShieldCheck } from 'lucide-react';
import { useCookie } from '../../context/CookieContext';
import Logo from '../../assets/logo.jpg';

export default function Footer() {
  const { openCookieSettings } = useCookie();
  const currentYear = new Date().getFullYear();

  return (
    <footer className="bg-[#f8f9fa] text-[#3c4043] border-t border-[#dadce0] shelf-cv">
      <div
        className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-10 sm:py-12"
        style={{ paddingBottom: 'calc(2.5rem + env(safe-area-inset-bottom, 0px))' }}
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 items-start">
          {/* Column 1: Brand & Tagline */}
          <div className="space-y-3">
            <Link to="/" className="inline-flex items-center gap-2.5 group py-1" title="Midusa Elibrary Home">
              <div className="w-9 h-9 rounded-lg bg-white flex items-center justify-center border border-[#dadce0] overflow-hidden flex-shrink-0">
                <img className="w-full h-full object-cover" src={Logo} alt="Midusa Elibrary Logo" width={36} height={36} />
              </div>
              <span className="text-lg font-bold tracking-tight select-none font-display">
                <span className="text-[#202124]">Midusa</span>
                <span className="text-[#1E90FF]">Elibrary</span>
              </span>
            </Link>
            <p className="text-xs text-[#64748b] max-w-sm leading-relaxed">
              Kenya’s digital eBookstore for personal growth, finance, psychology, and faith literature with instant M-PESA delivery.
            </p>
            <div className="inline-flex items-center gap-1.5 text-xs text-[#64748b]">
              <ShieldCheck className="w-4 h-4 text-[#16a34a]" />
              <span>Instant PDF delivery · Verified M-PESA checkout</span>
            </div>
          </div>

          {/* Column 2: Quick Links */}
          <div className="space-y-3">
            <p className="text-xs font-semibold text-[#202124] uppercase tracking-wider font-display">
              MidusaElibrary
            </p>
            <div className="grid grid-cols-2 gap-2.5 text-xs sm:text-[13px]">
              <Link to="/" className="text-[#5f6368] hover:text-[#1E90FF] transition-colors">
                Home
              </Link>
              <Link to="/library" className="text-[#5f6368] hover:text-[#1E90FF] transition-colors">
                All Books
              </Link>
              <Link to="/cart" className="text-[#5f6368] hover:text-[#1E90FF] transition-colors">
                Shopping Cart
              </Link>
              <Link to="/dashboard" className="text-[#5f6368] hover:text-[#1E90FF] transition-colors">
                My Library
              </Link>
              <Link to="/categories" className="text-[#5f6368] hover:text-[#1E90FF] transition-colors">
                Categories
              </Link>
              <Link to="/legal" className="text-[#5f6368] hover:text-[#1E90FF] transition-colors">
                Legal Policies
              </Link>
            </div>
          </div>

          {/* Column 3: Contact & Support */}
          <div className="space-y-3">
            <p className="text-xs font-semibold text-[#202124] uppercase tracking-wider font-display">
              Support
            </p>
            <div className="space-y-2 text-xs sm:text-[13px] text-[#5f6368]">
              <div className="flex items-center gap-2">
                <Phone className="w-4 h-4 text-[#16a34a]" />
                <a
                  href="https://wa.me/254112478220?text=Hi%20MidusaElibrary,%20I%20have%20an%20inquiry"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-[#1E90FF] transition-colors font-medium"
                >
                  0112 478 220
                </a>
              </div>
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-[#1E90FF]" />
                <a href="mailto:midusab@gmail.com" className="hover:text-[#1E90FF] transition-colors">
                  midusab@gmail.com
                </a>
              </div>
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[#1E90FF]" />
                <span>Nairobi, Kenya</span>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="mt-8 pt-6 border-t border-[#dadce0] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#64748b]">
          <p>© {currentYear} MidusaElibrary. All rights reserved.</p>

          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1">
            <Link to="/refund-policy" className="hover:text-[#202124] transition-colors">
              Refunds
            </Link>
            <Link to="/privacy" className="hover:text-[#202124] transition-colors">
              Privacy
            </Link>
            <Link to="/terms" className="hover:text-[#202124] transition-colors">
              Terms
            </Link>
            <button
              type="button"
              onClick={openCookieSettings}
              className="hover:text-[#202124] transition-colors cursor-pointer"
            >
              Cookies
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}
