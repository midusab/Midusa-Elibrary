import { Link } from 'react-router-dom';
import { FiBookOpen, FiHome } from 'react-icons/fi';
import SEO from '../components/seo/SEO';

export default function NotFound() {
  return (
    <div className="min-h-[75vh] flex items-center justify-center p-4">
      <SEO
        title="Page Not Found (404) | MidusaElibrary"
        description="The page you requested could not be found on MidusaElibrary."
        noindex={true}
      />
      <div className="max-w-md w-full text-center liquid-glass specular-sheen rounded-2xl p-8 border border-white/80 shadow-md">
        <div className="w-14 h-14 rounded-2xl bg-blue-50 text-[#1E90FF] flex items-center justify-center mx-auto mb-4">
          <FiBookOpen className="w-7 h-7" />
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 mb-2">Page Not Found</h1>
        <p className="text-xs sm:text-sm text-slate-500 mb-6 leading-relaxed">
          The page or eBook link you followed does not exist or may have moved.
        </p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <Link
            to="/"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-black text-white text-xs sm:text-sm font-bold hover:bg-zinc-800 transition-colors"
          >
            <FiHome className="w-4 h-4" />
            <span>Go Home</span>
          </Link>
          <Link
            to="/library"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#1E90FF] text-white text-xs sm:text-sm font-bold hover:bg-[#167CD9] transition-colors"
          >
            <FiBookOpen className="w-4 h-4" />
            <span>Browse Library</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
