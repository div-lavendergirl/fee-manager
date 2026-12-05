# Dance Fee Manager

A starter web app for monthly dance-class fee collection.

## Stack
- Backend: FastAPI + SQLAlchemy + SQLite
- Frontend: React + Vite
- WhatsApp: Meta WhatsApp Cloud API (optional; configure credentials)

## Run locally

### Backend
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app:app --reload
```

### Frontend
```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```
Open http://localhost:5173. Backend API docs: http://localhost:8000/docs.

## Billing workflow
1. Add students with parent WhatsApp number and per-class fee.
2. Select a billing month and enter classes taken per student.
3. Click Generate bills.
4. Send reminders. The scheduler repeats reminders every 5 days for unpaid bills.
5. Parents can reply `YES` to acknowledge payment intent. An incoming WhatsApp image is recorded as a screenshot reference. Verify the payment in the admin dashboard before marking it paid.

## WhatsApp setup
Create a Meta WhatsApp Business app and configure:
- `WHATSAPP_TOKEN`
- `WHATSAPP_PHONE_NUMBER_ID`
- `WHATSAPP_VERIFY_TOKEN`
- `WHATSAPP_TEMPLATE_NAME`

Meta generally requires approved message templates for business-initiated messages outside the customer-service window. Create a template with body variables for parent/student, month, classes, and amount. The sample sender attempts a template message; update the template component mapping to match your approved template.

Set the webhook URL to `https://YOUR_PUBLIC_HOST/webhook/whatsapp` and subscribe to `messages`. The GET verification endpoint is included. For local testing, use a secure tunnel.

**Important:** WhatsApp cannot be sent from a normal personal WhatsApp account through this app. A WhatsApp Business Platform account and approved setup are required. The app does not automatically treat a `YES` reply as proof of payment; admin verification is required.

## Production checklist
Add proper admin authentication, HTTPS, backups, audit logs, consent/opt-out handling, secure file storage, and deployment secrets before using real parent/student data. SQLite is suitable for a prototype; use PostgreSQL for production.
