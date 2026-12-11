import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCheck, BellRing, Calendar, Video, FlaskConical, Stethoscope, FileText, Trash2 } from 'lucide-react';
import { useNotifications, type AppNotification } from '../lib/notifications';
import { cn } from '../lib/utils';
import TranslatableText from '../components/TranslatableText';

export default function Notifications() {
  const navigate = useNavigate();
  const { notifications, unreadCount, markAsRead, markAllAsRead, clearAllNotifications } = useNotifications();
  const [tab, setTab] = useState<'all' | 'unread'>('all');
  const [showClearModal, setShowClearModal] = useState(false);
  const [isClearing, setIsClearing] = useState(false);

  const filteredNotifications = tab === 'all' 
    ? notifications 
    : notifications.filter(n => !n.read);

  const handleNotificationClick = (n: AppNotification) => {
    markAsRead(n.id);
    let route = '/bookings';
    if (n.type === 'HOME_NURSING' || n.type === 'nursing') route = '/services/home-nursing';
    else if (n.type === 'report') route = '/services/reports';
    
    navigate(route);
  };

  const getNotificationIcon = (type: string) => {
    switch (type) {
      case 'appointment': return <Calendar className="w-5 h-5 text-blue-500" />;
      case 'video': return <Video className="w-5 h-5 text-indigo-500" />;
      case 'lab': return <FlaskConical className="w-5 h-5 text-green-500" />;
      case 'nursing': return <Stethoscope className="w-5 h-5 text-purple-500" />;
      case 'report': return <FileText className="w-5 h-5 text-orange-500" />;
      default: return <BellRing className="w-5 h-5 text-slate-500" />;
    }
  };

  return (
    <div className="max-w-4xl mx-auto w-full flex flex-col min-h-[calc(100vh-64px)] px-4 sm:px-6 lg:px-8 py-4 sm:py-6 overflow-x-hidden">
      {/* Header */}
      <div className="bg-white sticky top-0 z-20 px-4 sm:px-6 py-4 border border-slate-100 flex items-center justify-between shadow-sm rounded-t-2xl">
        <div className="flex items-center gap-2 sm:gap-3">
          <button 
            onClick={() => navigate(-1)} 
            className="p-1 -ml-1 text-slate-600 hover:text-primary transition-colors rounded-full hover:bg-slate-50 cursor-pointer shrink-0"
            aria-label="Go back"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">Notifications</h1>
        </div>
        
        <div className="flex items-center gap-2 sm:gap-3">
          {unreadCount > 0 && (
            <button 
              onClick={markAllAsRead}
              className="text-xs sm:text-sm font-semibold text-primary hover:text-primary/80 flex items-center gap-1.5 transition-colors px-2.5 py-1.5 rounded-lg hover:bg-blue-50 cursor-pointer shrink-0"
            >
              <CheckCheck className="w-4 h-4" />
              <span className="hidden sm:inline">Mark all as read</span>
              <span className="sm:hidden">Mark read</span>
            </button>
          )}

          {notifications.length > 0 && (
            <button 
              onClick={() => setShowClearModal(true)}
              className="text-xs sm:text-sm font-semibold text-rose-600 hover:text-rose-700 flex items-center gap-1.5 transition-colors px-2.5 py-1.5 rounded-lg hover:bg-rose-50 cursor-pointer shrink-0"
            >
              <Trash2 className="w-4 h-4" />
              <span>Clear all</span>
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="bg-white px-4 sm:px-6 border-b border-x border-slate-100">
        <div className="flex gap-6">
          <button
            onClick={() => setTab('all')}
            className={cn(
              "pb-3 pt-4 text-sm font-semibold transition-colors relative cursor-pointer",
              tab === 'all' ? "text-primary" : "text-slate-500 hover:text-slate-700"
            )}
          >
            All
            {tab === 'all' && (
              <div className="absolute bottom-0 left-0 w-full h-0.5 bg-primary rounded-t-full" />
            )}
          </button>
          <button
            onClick={() => setTab('unread')}
            className={cn(
              "pb-3 pt-4 text-sm font-semibold transition-colors relative flex items-center gap-2 cursor-pointer",
              tab === 'unread' ? "text-primary" : "text-slate-500 hover:text-slate-700"
            )}
          >
            Unread
            {unreadCount > 0 && (
              <span className={cn(
                "px-2 py-0.5 rounded-full text-[10px] leading-none font-bold",
                tab === 'unread' ? "bg-primary/10 text-primary" : "bg-slate-100 text-slate-600"
              )}>
                {unreadCount}
              </span>
            )}
            {tab === 'unread' && (
              <div className="absolute bottom-0 left-0 w-full h-0.5 bg-primary rounded-t-full" />
            )}
          </button>
        </div>
      </div>

      {/* Notification List */}
      <div className="flex-1 bg-white p-4 sm:p-6 border-x border-b border-slate-100 rounded-b-2xl">
        {filteredNotifications.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="w-16 h-16 rounded-full bg-blue-50 flex items-center justify-center mb-4">
              <BellRing className="w-8 h-8 text-blue-200" />
            </div>
            <h3 className="text-lg font-semibold text-slate-800">
              {tab === 'all' ? "No notifications" : "No unread notifications"}
            </h3>
            <p className="text-slate-500 mt-1 max-w-[280px] text-xs sm:text-sm">
              {tab === 'all' 
                ? "You're all caught up. We'll notify you when something arrives." 
                : "You have read all your notifications."}
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {filteredNotifications.map((notification) => (
              <button
                key={notification.id}
                onClick={() => handleNotificationClick(notification)}
                className={cn(
                  "flex items-start gap-4 p-4 sm:p-5 rounded-2xl text-left transition-all border shadow-sm w-full cursor-pointer hover:shadow-md",
                  notification.read 
                    ? "bg-white border-slate-100 hover:border-slate-200 shadow-slate-100/50" 
                    : "bg-blue-50/40 border-blue-100 hover:border-blue-200 shadow-blue-100/20"
                )}
              >
                <div className={cn(
                  "w-11 h-11 rounded-xl flex items-center justify-center shrink-0 mt-0.5",
                  notification.read ? "bg-slate-100" : "bg-white shadow-sm"
                )}>
                  {getNotificationIcon(notification.type)}
                </div>
                
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    {!notification.read && (
                      <div className="w-2 h-2 rounded-full bg-primary shrink-0" />
                    )}
                    <h3 className={cn(
                      "text-sm sm:text-base truncate",
                      notification.read ? "font-medium text-slate-700" : "font-semibold text-slate-900"
                    )}>
                      <TranslatableText text={notification.title} scope="patient" containsPatientData showNotice={false} />
                    </h3>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-600 mb-2 leading-relaxed break-words">
                    <TranslatableText text={notification.message} scope="patient" containsPatientData />
                  </p>
                  <p className="text-[11px] sm:text-xs text-slate-400 font-medium">
                    {new Date(notification.createdAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Clear All Confirmation Modal */}
      {showClearModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl p-6 max-w-sm w-full shadow-2xl border border-slate-100 text-center space-y-4 animate-in zoom-in-95 duration-200">
            <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto shadow-sm border border-rose-100">
              <Trash2 className="w-7 h-7" />
            </div>

            <div className="space-y-1.5">
              <h3 className="text-lg font-bold text-slate-900">Clear all notifications?</h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                Are you sure you want to delete all notifications? This action cannot be undone.
              </p>
            </div>

            <div className="flex items-center gap-2.5 pt-2">
              <button
                type="button"
                disabled={isClearing}
                onClick={() => setShowClearModal(false)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-700 font-bold text-xs sm:text-sm hover:bg-slate-50 transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isClearing}
                onClick={async () => {
                  setIsClearing(true);
                  try {
                    await clearAllNotifications();
                  } finally {
                    setIsClearing(false);
                    setShowClearModal(false);
                  }
                }}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs sm:text-sm shadow-md shadow-rose-500/25 transition-all disabled:opacity-50"
              >
                {isClearing ? 'Clearing...' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
