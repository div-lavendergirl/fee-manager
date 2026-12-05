import os, json, calendar
from datetime import datetime, date, timedelta
from decimal import Decimal
from typing import Optional
import requests
from dotenv import load_dotenv
from fastapi import FastAPI, Depends, HTTPException, Request, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field
from sqlalchemy import create_engine, Column, Integer, String, Float, Boolean, Date, DateTime, ForeignKey, Text, UniqueConstraint
from sqlalchemy.orm import declarative_base, sessionmaker, Session, relationship
from apscheduler.schedulers.background import BackgroundScheduler

load_dotenv()
DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "sqlite:///./dance_fees.db"
)

if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = DATABASE_URL.replace(
        "postgres://", "postgresql://", 1
    )
engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {})
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)
Base = declarative_base()

class Student(Base):
    __tablename__ = "students"
    id = Column(Integer, primary_key=True)
    name = Column(String(120), nullable=False)
    parent_name = Column(String(120), default="")
    whatsapp = Column(String(30), nullable=False)
    fee_per_class = Column(Float, nullable=False)
    batch = Column(String(80), default="")
    active = Column(Boolean, default=True)
    bills = relationship("Bill", back_populates="student")

class Bill(Base):
    __tablename__ = "bills"
    id = Column(Integer, primary_key=True)
    student_id = Column(Integer, ForeignKey("students.id"), nullable=False)
    month = Column(String(7), nullable=False)
    classes_taken = Column(Integer, default=0)
    rate = Column(Float, nullable=False)
    amount = Column(Float, nullable=False)
    status = Column(String(20), default="pending") # pending, proof_received, paid
    parent_reply = Column(String(40), default="")
    screenshot_path = Column(String(500), default="")
    last_reminded_at = Column(DateTime, nullable=True)
    reminder_count = Column(Integer, default=0)
    paid_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    student = relationship("Student", back_populates="bills")
    __table_args__ = (UniqueConstraint("student_id", "month", name="uq_student_month"),)

class MessageLog(Base):
    __tablename__ = "message_logs"
    id = Column(Integer, primary_key=True)
    whatsapp = Column(String(30))
    message = Column(Text)
    direction = Column(String(10))
    created_at = Column(DateTime, default=datetime.utcnow)

Base.metadata.create_all(engine)
app = FastAPI(title="Dance Fee Manager API", version="1.0")

frontend_url = os.getenv("FRONTEND_URL", "").rstrip("/")

allowed_origins = ["http://localhost:5173"]

if frontend_url:
    allowed_origins.append(frontend_url)

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"]
)


def db():
    s = SessionLocal()
    try: yield s
    finally: s.close()

class StudentIn(BaseModel):
    name: str
    parent_name: str = ""
    whatsapp: str
    fee_per_class: float = Field(gt=0)
    batch: str = ""

class BillIn(BaseModel):
    student_id: int
    month: str
    classes_taken: int = Field(ge=0)

class StatusIn(BaseModel):
    status: str

def student_json(s):
    return {"id":s.id,"name":s.name,"parent_name":s.parent_name,"whatsapp":s.whatsapp,"fee_per_class":s.fee_per_class,"batch":s.batch,"active":s.active}

def bill_json(b):
    return {"id":b.id,"student_id":b.student_id,"student_name":b.student.name,"parent_name":b.student.parent_name,"whatsapp":b.student.whatsapp,"month":b.month,"classes_taken":b.classes_taken,"rate":b.rate,"amount":b.amount,"status":b.status,"parent_reply":b.parent_reply,"screenshot_path":b.screenshot_path,"reminder_count":b.reminder_count,"last_reminded_at":b.last_reminded_at.isoformat() if b.last_reminded_at else None,"paid_at":b.paid_at.isoformat() if b.paid_at else None}

@app.get("/api/health")
def health(): return {"status":"ok"}

@app.get("/api/students")
def students(db: Session = Depends(db)):
    return [student_json(x) for x in db.query(Student).order_by(Student.name).all()]

@app.post("/api/students")
def add_student(data: StudentIn, db: Session = Depends(db)):
    s = Student(**data.model_dump())
    db.add(s); db.commit(); db.refresh(s)
    return student_json(s)

@app.put("/api/students/{sid}")
def update_student(sid: int, data: StudentIn, db: Session = Depends(db)):
    s = db.get(Student, sid)
    if not s: raise HTTPException(404, "Student not found")
    for k,v in data.model_dump().items(): setattr(s,k,v)
    db.commit(); db.refresh(s)
    return student_json(s)

@app.delete("/api/students/{sid}")
def deactivate_student(sid: int, db: Session = Depends(db)):
    s = db.get(Student, sid)
    if not s: raise HTTPException(404, "Student not found")
    s.active = False; db.commit()
    return {"ok":True}

@app.post("/api/bills/generate")
def generate_bill(data: BillIn, db: Session = Depends(db)):
    if len(data.month) != 7 or data.month[4] != "-": raise HTTPException(400, "Month must be YYYY-MM")
    s = db.get(Student, data.student_id)
    if not s: raise HTTPException(404, "Student not found")
    b = db.query(Bill).filter_by(student_id=s.id, month=data.month).first()
    if b and b.status == "paid": raise HTTPException(409, "Paid bill cannot be regenerated")
    if not b: b = Bill(student_id=s.id, month=data.month, rate=s.fee_per_class); db.add(b)
    b.classes_taken = data.classes_taken
    b.rate = s.fee_per_class
    b.amount = round(data.classes_taken * s.fee_per_class, 2)
    db.commit(); db.refresh(b)
    return bill_json(b)

@app.get("/api/bills")
def bills(month: Optional[str] = None, db: Session = Depends(db)):
    q = db.query(Bill)
    if month: q = q.filter(Bill.month == month)
    return [bill_json(b) for b in q.join(Student).order_by(Student.name).all()]

@app.get("/api/summary")
def summary(month: str, db: Session = Depends(db)):
    rows = db.query(Bill).filter(Bill.month == month).all()
    billed = sum(b.amount for b in rows)
    collected = sum(b.amount for b in rows if b.status == "paid")
    pending = sum(b.amount for b in rows if b.status != "paid")
    return {"month":month,"students_billed":len(rows),"paid_count":sum(b.status=="paid" for b in rows),"pending_count":sum(b.status!="paid" for b in rows),"billed":round(billed,2),"collected":round(collected,2),"pending":round(pending,2)}

def send_whatsapp(bill: Bill, db: Session):
    token = os.getenv("WHATSAPP_TOKEN")
    phone_id = os.getenv("WHATSAPP_PHONE_NUMBER_ID")
    template = os.getenv("WHATSAPP_TEMPLATE_NAME", "dance_fee_reminder")
    if not token or not phone_id:
        raise HTTPException(503, "WhatsApp is not configured. Add Cloud API credentials to backend/.env.")
    month_label = datetime.strptime(bill.month, "%Y-%m").strftime("%B %Y")
    url = f"https://graph.facebook.com/v21.0/{phone_id}/messages"
    payload = {"messaging_product":"whatsapp","to":bill.student.whatsapp,"type":"template","template":{"name":template,"language":{"code":"en"},"components":[{"type":"body","parameters":[{"type":"text","text":bill.student.parent_name or "Parent"},{"type":"text","text":bill.student.name},{"type":"text","text":month_label},{"type":"text","text":str(bill.classes_taken)},{"type":"text","text":f"₹{bill.amount:,.2f}"}]}]}}
    r = requests.post(url, headers={"Authorization":f"Bearer {token}","Content-Type":"application/json"}, json=payload, timeout=20)
    if not r.ok: raise HTTPException(502, f"WhatsApp API error: {r.text[:300]}")
    msg = f"Fee reminder: {bill.student.name}, {month_label}, {bill.classes_taken} classes × ₹{bill.rate:.2f} = ₹{bill.amount:.2f}. Please reply YES after payment and share the payment screenshot."
    db.add(MessageLog(whatsapp=bill.student.whatsapp,message=msg,direction="out")); bill.last_reminded_at=datetime.utcnow(); bill.reminder_count += 1; db.commit()
    return {"sent":True,"reminder_count":bill.reminder_count}

@app.post("/api/bills/{bid}/remind")
def remind(bid:int, db:Session=Depends(db)):
    b=db.get(Bill,bid)
    if not b: raise HTTPException(404,"Bill not found")
    if b.status=="paid": raise HTTPException(400,"Already paid")
    return send_whatsapp(b,db)

@app.patch("/api/bills/{bid}/status")
def set_status(bid:int, data:StatusIn, db:Session=Depends(db)):
    if data.status not in ("pending","proof_received","paid"): raise HTTPException(400,"Invalid status")
    b=db.get(Bill,bid)
    if not b: raise HTTPException(404,"Bill not found")
    b.status=data.status
    if data.status=="paid": b.paid_at=datetime.utcnow()
    db.commit(); return bill_json(b)

@app.post("/api/bills/{bid}/screenshot")
def upload_screenshot(bid:int, file:UploadFile=File(...), db:Session=Depends(db)):
    b=db.get(Bill,bid)
    if not b: raise HTTPException(404,"Bill not found")
    if file.content_type not in ("image/png","image/jpeg","image/webp"): raise HTTPException(400,"Upload a PNG, JPEG or WebP image")
    os.makedirs("uploads",exist_ok=True)
    ext={"image/png":".png","image/jpeg":".jpg","image/webp":".webp"}[file.content_type]
    path=f"uploads/bill_{bid}_{int(datetime.utcnow().timestamp())}{ext}"
    with open(path,"wb") as f: f.write(file.file.read())
    b.screenshot_path=path; b.status="proof_received"; db.commit()
    return {"ok":True,"path":path}

@app.get("/webhook/whatsapp")
def verify_webhook(request: Request):
    # Meta verification uses hub.mode, hub.verify_token, hub.challenge query params.
    q=request.query_params
    if q.get("hub.mode")=="subscribe" and q.get("hub.verify_token")==os.getenv("WHATSAPP_VERIFY_TOKEN"):
        return PlainTextResponse(q.get("hub.challenge",""))
    raise HTTPException(403,"Webhook verification failed")

@app.post("/webhook/whatsapp")
async def whatsapp_webhook(request: Request, db:Session=Depends(db)):
    payload=await request.json()
    for entry in payload.get("entry",[]):
        for change in entry.get("changes",[]):
            for msg in change.get("value",{}).get("messages",[]):
                sender=msg.get("from","")
                text_body=msg.get("text",{}).get("body","").strip()
                db.add(MessageLog(whatsapp=sender,message=text_body or "[media received]",direction="in"))
                bills_for_parent=db.query(Bill).join(Student).filter(Student.whatsapp==sender, Bill.status!="paid").order_by(Bill.month.desc()).all()
                if text_body.upper()=="YES" and bills_for_parent:
                    bills_for_parent[0].parent_reply="YES"
                if msg.get("type")=="image" and bills_for_parent:
                    # Meta media is stored as a media ID; download requires authenticated Graph API retrieval.
                    bills_for_parent[0].screenshot_path="whatsapp-media:"+msg["image"].get("id","")
                    bills_for_parent[0].status="proof_received"
    db.commit()
    return {"ok":True}

def scheduled_reminders():
    interval=int(os.getenv("REMINDER_INTERVAL_DAYS","5"))
    db=SessionLocal()
    try:
        due=db.query(Bill).filter(Bill.status!="paid").all()
        for b in due:
            if not b.last_reminded_at or datetime.utcnow()-b.last_reminded_at >= timedelta(days=interval):
                try: send_whatsapp(b,db)
                except Exception as e: print(f"Reminder failed for bill {b.id}: {e}")
    finally: db.close()

scheduler=BackgroundScheduler()
scheduler.add_job(scheduled_reminders,"interval",hours=1,id="five_day_reminders",replace_existing=True)
scheduler.start()
