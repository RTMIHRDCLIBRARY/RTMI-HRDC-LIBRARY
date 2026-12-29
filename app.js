import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "./config.js";
const $=id=>document.getElementById(id);let sb,user,profile,books=[],members=[],selectedMemberId=null,selectedBookId=null;
const staff=()=>["admin","librarian"].includes(profile?.role);
function msg(id,t,error=false){$(id).textContent=t;$(id).style.color=error?"#a12828":""}
async function init(){
{
 $("login").classList.remove("hidden");
$("app").classList.add("hidden");
$("logout").classList.add("hidden");
$("registerPanel").classList.add("hidden");
}
 if(SUPABASE_URL.includes("PASTE_")||SUPABASE_PUBLISHABLE_KEY.includes("PASTE_")){msg("loginMsg","First add your Project URL and Publishable key in config.js.",true);return}
 sb=createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY);
 const {data:{session}}=await sb.auth.getSession();if(session)await enter(session.user);
 sb.auth.onAuthStateChange((_e,s)=>{
  if(s){
    setTimeout(()=>enter(s.user),0);
  }else{
    $("login").classList.remove("hidden");
    $("app").classList.add("hidden");
    $("logout").classList.add("hidden");
    $("cataloguePanel").classList.add("hidden");
  }
});
}

async function enter(u){
  user=u;
 const {data,error}=await sb.from("profiles")
 .select("full_name,role,member_code,program,session,account_status,phone,address,blood_group,profile_photo_path")
 .eq("id",u.id)
 .single();
 if(error||!data){msg("loginMsg","Profile not found. Ask the library administrator to check your profile.",true);return} 
 if(data.account_status!=="approved"){
 await sb.auth.signOut();
 msg("loginMsg","Your account is pending Admin approval or has been rejected. Please contact the Library Admin.",true);
 return;
}
profile=data;

$("myFullName").value=data.full_name||"";
$("myPhone").value=data.phone||"";
$("myAddress").value=data.address||"";
$("myBloodGroup").value=data.blood_group||"";
 // Populate Library ID Card
$("idCardName").textContent=data.full_name||"Member";
$("idCardMemberCode").textContent=data.member_code||"Not assigned";
$("idCardRole").textContent=data.role||"Member";
$("idCardProgram").textContent=data.program||"Not specified";
$("idCardSession").textContent=data.session||"Not specified";
// Generate member QR code
const qrBox=$("idCardQR");
qrBox.replaceChildren();

if(typeof window.QRCode==="function"){
 new window.QRCode(qrBox,{
  text:"RTMI-HRDC Library | Member ID: "+(data.member_code||"Not assigned"),
  width:110,
  height:110
 });
}else{
 qrBox.textContent="QR code library not loaded.";
}

const photoPreview=$("profilePhotoPreview");
photoPreview.style.display="none";

if(data.profile_photo_path){
 const {data:photoData,error:photoError}=await sb.storage
  .from("profile-photos")
  .createSignedUrl(data.profile_photo_path,3600);

 if(photoError){
 console.error("PHOTO URL ERROR:",photoError);
}else if(photoData?.signedUrl){
 photoPreview.src=photoData.signedUrl;
 photoPreview.style.display="block";
$("idCardPhoto").src=photoData.signedUrl;
$("idCardPhoto").style.display="block";
 photoPreview.onerror=()=>{
  console.error("PHOTO IMAGE LOAD ERROR:",photoPreview.src);
 };
}
}
$("login").classList.add("hidden");
$("app").classList.remove("hidden");
$("logout").classList.remove("hidden");

showDashboardSection("homeSection");
 $("who").textContent=(data.full_name||"Library user")+" • "+u.email;$("role").textContent=data.role||"member";
 $("staff").classList.toggle("hidden",!staff());
 for (let i = 1; i <= 4; i++) {
  $("galleryUploadBox" + i).classList.toggle("hidden", !staff());
}
 $("noticeAdminForm").classList.toggle("hidden",!staff());
 $("statsPanel").classList.toggle("hidden",!staff());
 $("actionHead").classList.toggle("hidden",!staff());
 $("membersPanel").classList.toggle("hidden",!staff());
 $("pendingApprovalsPanel").classList.toggle("hidden",!staff());
if(staff())await loadPendingRegistrations();
await loadBooks();
 await loadNotices();
 await loadGalleryPhotos();
 await loadDigitalLibrary();
 


if(staff()){
 await loadMembers();
 await loadDashboardStats();
}
} 
async function loadDigitalItems(categoryId = null) {
  let query = sb
  .from("digital_library_items")
  .select("*, digital_library_categories(name)")
  .order("created_at", { ascending: false });

if (categoryId) {
  query = query.eq("category_id", categoryId);
}

const { data: items, error } = await query;

  if (error) {
    $("digitalItems").textContent = error.message;
    return;
  }

  if (!items || items.length === 0) {
    $("digitalItems").innerHTML = "<p>No digital materials available yet.</p>";
    return;
  }

  const cards = await Promise.all(items.map(async item => {
    const { data: file, error: fileError } = await sb.storage
      .from("digital-library-pdfs")
      .createSignedUrl(item.file_path, 3600);

    const category = item.digital_library_categories?.name || "Uncategorized";

    return `
      <article class="digital-item">
        <h3>${escapeNoticeText(item.title)}</h3>
        <p>Category: ${escapeNoticeText(category)}</p>
        <p>Author: ${escapeNoticeText(item.author || "Not specified")}</p>
        <p>${escapeNoticeText(item.description || "")}</p>
        ${!fileError && file?.signedUrl
          ? `<a href="${escapeNoticeText(file.signedUrl)}" target="_blank" rel="noopener">📖 Read PDF</a>`
          : "<p>PDF unavailable.</p>"}
      </article>
    `;
  }));

  $("digitalItems").innerHTML = cards.join("");
}
// ADD DIGITAL LIBRARY CATEGORY
$("digitalCategoryForm").onsubmit = async e => {
  e.preventDefault();

  if (!staff()) return;

  const name = $("digitalCategoryName").value.trim();

  if (!name) return;

  msg("digitalCategoryMsg", "Saving category...");

  const { error } = await sb
    .from("digital_library_categories")
    .insert({ name });

  if (error) {
    msg("digitalCategoryMsg", error.message, true);
    return;
  }

  $("digitalCategoryForm").reset();
  msg("digitalCategoryMsg", "Category added successfully!");
  await loadDigitalLibrary();
};

// UPLOAD DIGITAL LIBRARY PDF
$("digitalItemForm").onsubmit = async e => {
  e.preventDefault();

  if (!staff()) return;

  const categoryId = $("digitalItemCategory").value;
  const title = $("digitalItemTitle").value.trim();
  const author = $("digitalItemAuthor").value.trim();
  const description = $("digitalItemDescription").value.trim();
  const file = $("digitalItemPdf").files[0];

  if (!categoryId || !title || !file) {
    msg("digitalItemMsg", "Please select a category, enter a title and select a PDF.", true);
    return;
  }

  if (file.type !== "application/pdf") {
    msg("digitalItemMsg", "Please select a PDF file.", true);
    return;
  }

  if (file.size > 20 * 1024 * 1024) {
    msg("digitalItemMsg", "PDF must be smaller than 20 MB.", true);
    return;
  }

  msg("digitalItemMsg", "Uploading PDF...");

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const filePath = user.id + "/" + Date.now() + "-" + safeName;

  const { error: uploadError } = await sb.storage
    .from("digital-library-pdfs")
    .upload(filePath, file, {
      contentType: "application/pdf"
    });

  if (uploadError) {
    msg("digitalItemMsg", uploadError.message, true);
    return;
  }

  const { error: insertError } = await sb
    .from("digital_library_items")
    .insert({
      category_id: categoryId,
      title,
      author: author || null,
      description: description || null,
      file_path: filePath,
      file_name: file.name,
      created_by: user.id
    });

  if (insertError) {
    await sb.storage.from("digital-library-pdfs").remove([filePath]);
    msg("digitalItemMsg", insertError.message, true);
    return;
  }

  $("digitalItemForm").reset();
  msg("digitalItemMsg", "PDF uploaded successfully!");
  await loadDigitalItems();
};

// RTMI-HRDC PHOTO GALLERY

async function loadGalleryPhotos() {
  const bucket = sb.storage.from("gallery-photos");

  for (let i = 1; i <= 4; i++) {
    const path = "slot-" + i;
    const { data } = bucket.getPublicUrl(path);

    const photo = $("galleryPhoto" + i);

    photo.onerror = () => {
      photo.style.display = "none";
    };

    photo.onload = () => {
      photo.style.display = "block";
    };

    photo.src = data.publicUrl + "?t=" + Date.now();
  }
}
// GALLERY PHOTO UPLOAD

for (let i = 1; i <= 4; i++) {
  $("galleryUpload" + i).addEventListener("change", async function(e) {
    const file = e.target.files[0];

    if (!file) return;

    if (!staff()) {
      msg("galleryMsg" + i, "You are not allowed to upload.", true);
      return;
    }

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      msg("galleryMsg" + i, "Please select JPG, PNG or WebP.", true);
      e.target.value = "";
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      msg("galleryMsg" + i, "Photo size must be below 5 MB.", true);
      e.target.value = "";
      return;
    }

    msg("galleryMsg" + i, "Uploading...");

    const path = "slot-" + i;

    const { error } = await sb.storage
      .from("gallery-photos")
      .upload(path, file, {
        upsert: true,
        contentType: file.type
      });

    if (error) {
      msg("galleryMsg" + i, error.message, true);
    } else {
      const { data } = sb.storage
        .from("gallery-photos")
        .getPublicUrl(path);

      $("galleryPhoto" + i).src = data.publicUrl + "?t=" + Date.now();

      msg("galleryMsg" + i, "Photo uploaded successfully!");
    }

    e.target.value = "";
  });
}
// DIGITAL LIBRARY
async function loadDigitalLibrary() {
  const { data: categories, error } = await sb
    .from("digital_library_categories")
    .select("*")
    .order("name");

  if (error) {
    $("digitalCategoryList").textContent = error.message;
    return;
  }

  const categorySelect = $("digitalItemCategory");
  categorySelect.innerHTML = '<option value="">Select category</option>';

  (categories || []).forEach(category => {
    categorySelect.add(new Option(category.name, category.id));
  });

 const isAdmin = profile?.role === "admin";

$("digitalCategoryList").innerHTML = categories.length
  ? categories.map(category => `
      <div class="digital-category">
        <button type="button"
          data-digital-category="${category.id}">
          ${escapeNoticeText(category.name)}
        </button>

        ${isAdmin ? `
          <button type="button"
            data-edit-category="${category.id}">
            Edit
          </button>

          <button type="button"
            data-delete-category="${category.id}">
            Delete
          </button>
        ` : ""}
      </div>
    `).join("")
  : "<p>No categories added yet.</p>";

$("digitalCategoryList").onclick = async e => {
  const editButton = e.target.closest("[data-edit-category]");
  const deleteButton = e.target.closest("[data-delete-category]");
  const categoryButton = e.target.closest("[data-digital-category]");

  if (editButton || deleteButton) {
    if (profile?.role !== "admin") return;
  }

  if (editButton) {
    const category = categories.find(
      c => c.id === editButton.dataset.editCategory
    );

    const newName = prompt("Enter new category name:", category.name);

    if (!newName || !newName.trim()) return;

    const { error } = await sb
      .from("digital_library_categories")
      .update({ name: newName.trim() })
      .eq("id", category.id);

    if (error) {
      alert(error.message);
      return;
    }

    await loadDigitalLibrary();
    return;
  }

  if (deleteButton) {
    const id = deleteButton.dataset.deleteCategory;

    if (!confirm("Are you sure you want to delete this category?")) return;

    const { error } = await sb
      .from("digital_library_categories")
      .delete()
      .eq("id", id);

    if (error) {
      alert(error.message);
      return;
    }

    alert("Category deleted successfully!");
    await loadDigitalLibrary();
    return;
  }

  if (categoryButton) {
    await loadDigitalItems(categoryButton.dataset.digitalCategory);
  }
};
  $("digitalStaffTools").classList.toggle("hidden", !staff());

  await loadDigitalItems();
}
// DASHBOARD SECTION NAVIGATION
function showDashboardSection(sectionId){
  const sectionIds = [
    "homeSection",
    "profilePanel",
    "idCardPanel",
    "cataloguePanel",
   "digitalLibraryPanel",
    "noticeBoardPanel",
   "galleryPanel",
    "staff",
    "membersPanel",
    "pendingApprovalsPanel"
  ];

  sectionIds.forEach(id=>{
    $(id).classList.toggle("hidden", id !== sectionId);
  });

  document.querySelectorAll("#dashboardMenu button").forEach(button=>{
    button.classList.toggle(
      "active",
      button.dataset.section === sectionId
    );
  });
}

$("dashboardMenu").addEventListener("click", e=>{
  const button = e.target.closest("button[data-section]");
  if(!button) return;

  if(button.classList.contains("staff-menu") && !staff()) return;

  showDashboardSection(button.dataset.section);
});

// NOTICE BOARD
function escapeNoticeText(value){
 return String(value??"").replace(/[&<>"']/g,ch=>({
  "&":"&amp;",
  "<":"&lt;",
  ">":"&gt;",
  '"':"&quot;",
  "'":"&#39;"
 })[ch]);
}
// Load notices with PDF and Picture attachments
async function loadNotices(){
 const {data,error}=await sb.from("notices")
  .select("*")
  .order("is_important",{ascending:false})
  .order("published_at",{ascending:false});

 if(error){
  $("noticeList").textContent="Unable to load notices: "+error.message;
  return;
 }

 const today=new Date().toISOString().slice(0,10);
 const notices=(data||[]).filter(n=>!n.expiry_date||n.expiry_date>=today);

 if(!notices.length){
  $("noticeList").innerHTML="<p>No notices available.</p>";
  return;
 }

 const cards=await Promise.all(notices.map(async n=>{
  let attachmentHTML="";

  if(n.attachment_path){
   const {data:fileData,error:fileError}=await sb.storage
    .from("notice-attachments")
    .createSignedUrl(n.attachment_path,3600);

   if(!fileError && fileData?.signedUrl){
    const url=escapeNoticeText(fileData.signedUrl);
    const name=escapeNoticeText(n.attachment_name||"Attachment");
    const type=String(n.attachment_type||"").toLowerCase();

    if(type==="application/pdf"){
     attachmentHTML=`<p>📄 <a href="${url}" target="_blank" rel="noopener">View PDF: ${name}</a></p>`;
    }else if(["image/jpeg","image/png","image/webp"].includes(type)){
     attachmentHTML=`
      <p><img src="${url}" alt="${name}"
       style="max-width:100%;height:auto;border-radius:8px;"></p>
      <p><a href="${url}" target="_blank" rel="noopener">View Picture</a></p>
     `;
    }
   }else{
    attachmentHTML="<p>Attachment could not be loaded.</p>";
   }
  }

  return `
   <article class="notice-item">
    <h3>${escapeNoticeText(n.title)}</h3>
    <small>${escapeNoticeText(n.notice_type)} • ${new Date(n.published_at).toLocaleDateString()}</small>
    ${n.is_important?'<p><strong>⭐ IMPORTANT NOTICE</strong></p>':""}
    <p>${escapeNoticeText(n.message).replace(/\n/g,"<br>")}</p>
    ${attachmentHTML}
    ${staff()?`
     <button type="button" data-edit-notice="${n.id}">Edit</button>
     <button type="button" data-delete-notice="${n.id}">Delete</button>
    `:""}
   </article>
  `;
 }));

 $("noticeList").innerHTML=cards.join("");
}


// Publish notice with PDF or Picture attachment
$("noticeForm").onsubmit=async e=>{
 e.preventDefault();

 if(!staff())return;

 const file=$("noticeAttachment").files[0];
 let attachmentPath=null;

 if(file){
  const allowedTypes=[
   "application/pdf",
   "image/jpeg",
   "image/png",
   "image/webp"
  ];

  if(!allowedTypes.includes(file.type)){
   msg("noticeMsg","Only PDF, JPG, PNG and WebP files are allowed.",true);
   return;
  }

  if(file.size>10*1024*1024){
   msg("noticeMsg","File size must not exceed 10 MB.",true);
   return;
  }

  const safeName=file.name.replace(/[^a-zA-Z0-9._-]/g,"_");
  attachmentPath=user.id+"/"+Date.now()+"-"+safeName;

  const {error:uploadError}=await sb.storage
   .from("notice-attachments")
   .upload(attachmentPath,file);

  if(uploadError){
   msg("noticeMsg",uploadError.message,true);
   return;
  }
 }

 const record={
  title:$("noticeTitle").value.trim(),
  message:$("noticeMessage").value.trim(),
  notice_type:$("noticeType").value,
  is_important:$("noticeImportant").checked,
  expiry_date:$("noticeExpiry").value||null,
  created_by:user.id,
  attachment_path:attachmentPath,
  attachment_name:file?file.name:null,
  attachment_type:file?file.type:null
 };

 const {error}=await sb.from("notices").insert(record);

 if(error){
  if(attachmentPath){
   await sb.storage.from("notice-attachments").remove([attachmentPath]);
  }
  msg("noticeMsg",error.message,true);
  return;
 }

 $("noticeForm").reset();
 msg("noticeMsg","Notice published successfully!");
 await loadNotices();
};
// Edit and delete notices
$("noticeList").addEventListener("click",async e=>{
 const editId=e.target.dataset.editNotice;
 const deleteId=e.target.dataset.deleteNotice;

 if(!staff())return;

 if(editId){
  const notice=(await sb.from("notices")
   .select("*").eq("id",editId).single()).data;

  if(!notice)return;

  const title=prompt("Edit notice title:",notice.title);
  if(title===null)return;

  const message=prompt("Edit notice message:",notice.message);
  if(message===null)return;

  const {error}=await sb.from("notices")
   .update({title:title.trim(),message:message.trim()})
   .eq("id",editId);

  if(error)alert(error.message);
  else await loadNotices();
 }

 if(deleteId && confirm("Are you sure you want to delete this notice?")){
  const {error}=await sb.from("notices").delete().eq("id",deleteId);

  if(error)alert(error.message);
  else await loadNotices();
 }
});
async function loadBooks(){
 const {data,error}=await sb.from("books").select("id,accession_no,title,author,isbn,ddc_number,category,publisher,edition,total_copies,shelf_location,description,pdf_path").order("title").limit(1000);
 if(error){msg("catalogueMsg",error.message,true);return}
 books=data||[];
$("count").textContent=books.length;
if(staff()) $("statBooks").textContent=books.length;
render();
}
function render(){
 const q=$("search").value.toLowerCase().trim(),body=$("rows");body.replaceChildren();
 const filtered=books.filter(b=>[b.title,b.author,b.isbn,b.accession_no,b.category].some(v=>String(v||"").toLowerCase().includes(q)));
 if(!filtered.length){const tr=document.createElement("tr"),td=document.createElement("td");td.colSpan=6;td.textContent="No matching books found.";tr.append(td);body.append(tr);return}
 for(const b of filtered){const tr=document.createElement("tr");[b.accession_no,(b.title||"")+(b.author?"\n"+b.author:""),b.ddc_number,b.category].forEach((v,i)=>{const td=document.createElement("td");td.textContent=v||"—";if(i===1)td.style.whiteSpace="pre-line";tr.append(td)});
 
const pdf=document.createElement("td");

if(b.pdf_path){
 const read=document.createElement("button");
 read.type="button";
 read.textContent="Read Online";

 read.onclick=async()=>{
  const {data,error}=await sb.storage
   .from("library-pdfs")
   .createSignedUrl(b.pdf_path,3600);

  if(error){
   msg("catalogueMsg",error.message,true);
  }else{
   window.open(data.signedUrl,"_blank","noopener,noreferrer");
  }
 };

 const download=document.createElement("button");
 download.type="button";
 download.textContent="Download PDF";

 download.onclick=async()=>{
  const {data,error}=await sb.storage
   .from("library-pdfs")
   .download(b.pdf_path);

  if(error){
   msg("catalogueMsg",error.message,true);
   return;
  }

  const url=URL.createObjectURL(data);
  const link=document.createElement("a");
  link.href=url;
  link.download=(b.title||"library-book")+".pdf";
  link.click();
  URL.revokeObjectURL(url);
 };

 pdf.append(read,download);
}else{
 pdf.textContent="Not uploaded";
}

tr.append(pdf);
if(staff()){
 const td=document.createElement("td");
 const btn=document.createElement("button");
 const editBtn=document.createElement("button");
 editBtn.type="button";
 editBtn.textContent="Edit";
 editBtn.onclick=()=>editBook(b);
 td.append(editBtn);
 btn.textContent="Delete";

 btn.onclick=async()=>{
  if(!confirm("Delete this book record?"))return;

  const {error}=await sb
   .from("books")
   .delete()
   .eq("id",b.id);

  if(error){
   msg("catalogueMsg",error.message,true);
  }else{
   await loadBooks();
  }
 };

 td.append(btn);
 tr.append(td);
}

body.append(tr);
}
}
const memberColumns="id,full_name,member_code,role,email,phone,program,department,designation,address,status,account_status,joining_date,expiry_date";
async function loadMembers(){
 msg("memberMsg","Loading members…");
 const {data,error}=await sb.from("profiles").select(memberColumns).order("full_name",{ascending:true}).limit(1000);
 if(error){msg("memberMsg",error.message,true);return}
 members=data||[];$("memberCount").textContent=members.length;renderMembers();msg("memberMsg","Member records loaded.");
}
  async function loadDashboardStats(){
 if(!staff())return;

 const [membersResult,pendingResult,staffResult]=await Promise.all([
  sb.from("profiles").select("id",{count:"exact",head:true})
   .in("role",["student","teacher","staff"])
   .eq("account_status","approved"),

  sb.from("profiles").select("id",{count:"exact",head:true})
   .eq("account_status","pending"),

  sb.from("profiles").select("id",{count:"exact",head:true})
   .in("role",["admin","librarian"])
   .eq("account_status","approved")
 ]);

 if(membersResult.error || pendingResult.error || staffResult.error){
  console.error("Dashboard statistics error:",
   membersResult.error,pendingResult.error,staffResult.error);
  return;
 }

 $("statMembers").textContent=membersResult.count??0;
 $("statPending").textContent=pendingResult.count??0;
 $("statStaff").textContent=staffResult.count??0;
}
function renderMembers(){
 const q=$("memberSearch").value.toLowerCase().trim();
 const body=$("memberRows");
 body.replaceChildren();

 const filtered=members.filter(m=>
  [m.full_name,m.member_code,m.email,m.phone,m.role,m.program]
  .some(v=>String(v||"").toLowerCase().includes(q))
 );

 if(!filtered.length){
  const tr=document.createElement("tr");
  const td=document.createElement("td");
  td.colSpan=7;
  td.textContent="No matching members found.";
  tr.append(td);
  body.append(tr);
  return;
 }

 for(const m of filtered){
  const tr=document.createElement("tr");

  [m.member_code,m.full_name,m.role,m.program,m.phone,
   m.account_status||"unknown"]
  .forEach(v=>{
   const td=document.createElement("td");
   td.textContent=v||"—";
   tr.append(td);
  });

  const td=document.createElement("td");

  const edit=document.createElement("button");
  edit.type="button";
  edit.textContent="Edit";
  edit.onclick=()=>editMember(m);
  td.append(edit);

 if(profile?.role==="admin" && m.role!=="admin" &&
   (m.account_status==="approved" || m.account_status==="rejected")){
   const access=document.createElement("button");
   access.type="button";
   access.textContent=m.account_status==="approved"
    ?"Deactivate":"Reactivate";
   access.onclick=()=>changeMemberAccess(
    m.id,
    m.account_status==="approved"?"deactivate":"reactivate"
   );
   td.append(access);
  }

  tr.append(td);
  body.append(tr);
 }
}

async function changeMemberAccess(memberId, action){
 if(profile?.role!=="admin"){
  alert("Only the Admin can change member access.");
  return;
 }

 const member=members.find(m=>m.id===memberId);
 if(!member || member.role==="admin"){
  alert("This administrator account cannot be changed here.");
  return;
 }

 const nextStatus=action==="deactivate"?"rejected":"approved";

 if(!confirm("Are you sure you want to "+action+" this member?")) return;

 const {error}=await sb.from("profiles")
  .update({account_status:nextStatus})
  .eq("id",memberId);

 if(error){
  alert("Error: "+error.message);
  return;
 }

 alert("Member access updated successfully.");
 await loadMembers();
}

function editMember(m){
 selectedMemberId=m.id;$("memberFormTitle").textContent="Edit member: "+(m.full_name||m.member_code||"Profile");
 for(const id of ["fullName","memberCode","memberEmail","memberPhone","memberProgram","memberDepartment","memberDesignation","memberAddress","memberStatus","joiningDate","expiryDate"]){
  const key={fullName:"full_name",memberCode:"member_code",memberEmail:"email",memberPhone:"phone",memberProgram:"program",memberDepartment:"department",memberDesignation:"designation",memberAddress:"address",memberStatus:"status",joiningDate:"joining_date",expiryDate:"expiry_date"}[id];
  $(id).value=m[key]||"";
 }
 $("memberRole").textContent=m.role||"student";$("memberEditor").classList.remove("hidden");msg("memberEditMsg","");
 $("memberEditor").scrollIntoView({behavior:"smooth",block:"start"});
}
$("loginForm").onsubmit=async e=>{e.preventDefault();msg("loginMsg","Signing in…");const {data,error}=await sb.auth.signInWithPassword({email:$("email").value.trim(),password:$("password").value});if(error)msg("loginMsg",error.message,true);else await enter(data.user)};
$("logout").onclick=()=>sb.auth.signOut();$("search").oninput=render;
// Edit existing book
function editBook(b){
 selectedBookId=b.id;

 $("accession").value=b.accession_no||"";
 $("title").value=b.title||"";
 $("author").value=b.author||"";
 $("isbn").value=b.isbn||"";
 $("ddc").value=b.ddc_number||"";
 $("category").value=b.category||"";
 $("publisher").value=b.publisher||"";
 $("edition").value=b.edition||"";
 $("copies").value=b.total_copies||1;
 $("shelf").value=b.shelf_location||"";
 $("description").value=b.description||"";

 $("pdf").value="";

 $("bookForm").querySelector('button[type="submit"]').textContent="Save Changes";

 msg("bookMsg","Editing: "+b.title);
 $("bookForm").scrollIntoView({behavior:"smooth",block:"center"});
}


$("bookForm").onsubmit=async e=>{
 e.preventDefault();
 if(!staff())return;

 msg("bookMsg","Saving…");

 const f=$("pdf").files[0];

 if(f&&f.type!=="application/pdf"){
  msg("bookMsg","Select a PDF file only.",true);
  return;
 }

 const rec={
  accession_no:$("accession").value.trim(),
  title:$("title").value.trim(),
  author:$("author").value.trim()||null,
  isbn:$("isbn").value.trim()||null,
  ddc_number:$("ddc").value.trim()||null,
  category:$("category").value.trim()||null,
  publisher:$("publisher").value.trim()||null,
  edition:$("edition").value.trim()||null,
  total_copies:Number($("copies").value)||1,
  shelf_location:$("shelf").value.trim()||null,
  description:$("description").value.trim()||null
 };

 if(f){
  const path=Date.now()+"-"+f.name.replace(/[^a-zA-Z0-9._-]/g,"_");

  const {error:uploadError}=await sb.storage
   .from("library-pdfs")
   .upload(path,f,{contentType:"application/pdf"});

  if(uploadError){
   msg("bookMsg",uploadError.message,true);
   return;
  }

  rec.pdf_path=path;
 }

 let result;

 if(selectedBookId){
  result=await sb.from("books")
   .update(rec)
   .eq("id",selectedBookId);
 }else{
  result=await sb.from("books").insert(rec);
 }

 if(result.error){
  msg("bookMsg",result.error.message,true);
  return;
 }

 selectedBookId=null;
 e.target.reset();
 $("copies").value=1;
 $("bookForm").querySelector('button[type="submit"]').textContent="Save book";

 msg("bookMsg","Book saved successfully.");
 await loadBooks();
};

$("memberSearch").oninput=renderMembers;
$("memberForm").onsubmit=async e=>{
 e.preventDefault();if(!staff()||!selectedMemberId){msg("memberEditMsg","Select an existing member using the Edit button first.",true);return}
 msg("memberEditMsg","Saving member details…");
 const rec={full_name:$("fullName").value.trim(),member_code:$("memberCode").value.trim()||null,email:$("memberEmail").value.trim()||null,phone:$("memberPhone").value.trim()||null,program:$("memberProgram").value.trim()||null,department:$("memberDepartment").value.trim()||null,designation:$("memberDesignation").value.trim()||null,address:$("memberAddress").value.trim()||null,status:$("memberStatus").value||"Active",joining_date:$("joiningDate").value||null,expiry_date:$("expiryDate").value||null};
 const {error}=await sb.from("profiles").update(rec).eq("id",selectedMemberId);
 if(error){msg("memberEditMsg",error.message,true);return}
 msg("memberEditMsg","Member details saved successfully.");await loadMembers();
};
$("cancelMemberEdit").onclick=()=>{$("memberForm").reset();selectedMemberId=null;$("memberEditor").classList.add("hidden");msg("memberEditMsg","")}; 

async function loadPendingRegistrations(){
 const {data,error}=await sb
  .from("profiles")
  .select("id,full_name,email,requested_role,phone,account_status")
  .eq("account_status","pending")
  .order("updated_at",{ascending:false});

 if(error){
  msg("approvalMsg",error.message,true);
  return;
 }

 const body=$("pendingRows");
 body.replaceChildren();

 if(!data||data.length===0){
  const tr=document.createElement("tr");
  const td=document.createElement("td");
  td.colSpan=5;
  td.textContent="No pending registrations.";
  tr.append(td);
  body.append(tr);
  msg("approvalMsg","No pending requests.");
  return;
 }

 for(const m of data){
  const tr=document.createElement("tr");

  [m.full_name,m.email,m.requested_role,m.phone].forEach(value=>{
   const td=document.createElement("td");
   td.textContent=value||"—";
   tr.append(td);
  });

  const td=document.createElement("td");

  const approve=document.createElement("button");
  approve.textContent="Approve";
  approve.onclick=()=>approveMember(m.id,m.requested_role);

  const reject=document.createElement("button");
  reject.textContent="Reject";
  reject.onclick=()=>rejectMember(m.id);

  td.append(approve,reject);
  tr.append(td);
  body.append(tr);
 }

 msg("approvalMsg",data.length+" pending request(s) found.");
}

async function approveMember(id,requestedRole){
 if(!staff())return;
 if(!confirm("Approve this registration?"))return;

 const allowedRoles=["student","teacher","staff"];
 const finalRole=allowedRoles.includes(requestedRole)
  ?requestedRole
  :"student";

 const {error}=await sb
  .from("profiles")
  .update({role:finalRole,account_status:"approved"})
  .eq("id",id)
  .eq("account_status","pending");

 if(error){
  msg("approvalMsg",error.message,true);
  return;
 }

 msg("approvalMsg","Registration approved successfully.");
 await loadPendingRegistrations();
 await loadMembers();
}

async function rejectMember(id){
 if(!staff())return;
 if(!confirm("Reject this registration?"))return;

 const {error}=await sb
  .from("profiles")
  .update({account_status:"rejected"})
  .eq("id",id)
  .eq("account_status","pending");

 if(error){
  msg("approvalMsg",error.message,true);
  return;
 }

 msg("approvalMsg","Registration rejected.");
 await loadPendingRegistrations();
 await loadMembers();
}
// Edit Profile Button
$("editProfileBtn").onclick=()=>{
 $("profileForm").scrollIntoView({
  behavior:"smooth",
  block:"center"
 });
 $("myFullName").focus();
 msg("profileMsg","You can now edit your profile. Click Save My Profile when finished.");
};
// Save My Profile
$("profileForm").onsubmit=async e=>{
 e.preventDefault();

 const fullName=$("myFullName").value.trim();
 const phone=$("myPhone").value.trim();
 const address=$("myAddress").value.trim();
 const bloodGroup=$("myBloodGroup").value;
 const photo=$("myPhoto").files[0];

 if(!fullName){
  msg("profileMsg","Please enter your full name.",true);
  return;
 }

 msg("profileMsg","Saving your profile...");

 try{
  let photoPath=profile.profile_photo_path||null;

  if(photo){
   if(!["image/jpeg","image/png","image/webp"].includes(photo.type)){
    msg("profileMsg","Please select a JPG, PNG, or WEBP image.",true);
    return;
   }

   if(photo.size>3*1024*1024){
    msg("profileMsg","Photo must be smaller than 3 MB.",true);
    return;
   }

   const safeName=photo.name.replace(/[^a-zA-Z0-9._-]/g,"_");
   photoPath=user.id+"/"+Date.now()+"-"+safeName;

   const {error:uploadError}=await sb.storage
    .from("profile-photos")
    .upload(photoPath,photo,{contentType:photo.type});

   if(uploadError)throw uploadError;
  }

  const {error}=await sb.rpc("update_my_profile",{
   p_full_name:fullName,
   p_phone:phone,
   p_address:address,
   p_blood_group:bloodGroup,
   p_profile_photo_path:photoPath
  });

  if(error)throw error;

  profile.full_name=fullName;
  profile.phone=phone;
  profile.address=address;
  profile.blood_group=bloodGroup;
  profile.profile_photo_path=photoPath;

$("who").textContent=fullName+" • "+(user?.email||"");
  $("myPhoto").value="";
  msg("profileMsg","Profile updated successfully!");

 }catch(error){
  msg("profileMsg",error.message,true);
 }
};

$("backToLogin").onclick=()=>{
 $("registerPanel").classList.add("hidden");
 $("login").classList.remove("hidden");
};
// Registration system
$("registerForm").onsubmit=async e=>{
 e.preventDefault();

 const password=$("regPassword").value;

 if(password!==$("regPassword2").value){
  msg("registerMsg","Passwords do not match.",true);
  return;
 }

 msg("registerMsg","Submitting registration...");

 const metadata={
  full_name:$("regName").value.trim(),
  requested_role:$("regRole").value,
  class_id:$("regClassId").value.trim(),
  session:$("regSession").value.trim(),
  phone:$("regPhone").value.trim(),
  blood_group:$("regBlood").value,
  course_name:$("regCourse").value.trim(),
  college_name:$("regCollege").value.trim(),
  department:$("regDepartment").value.trim(),
  academic_year:$("regYear").value.trim(),
  roll_number:$("regRoll").value.trim(),
  registration_number:$("regRegistration").value.trim()
 };

 try{
  const {data,error}=await sb.auth.signUp({
   email:$("regEmail").value.trim(),
   password,
   options:{data:metadata}
  });

  if(error){
   msg("registerMsg",error.message,true);
   return;
  }

  $("registerForm").reset();

  msg("registerMsg",data.session
   ? "Registration submitted. Your account is pending Admin approval."
   : "Registration created. Please check your email to confirm your address. Your account is pending Admin approval.");

 }catch(error){
  msg("registerMsg",error.message,true);
 }
};

$("showRegister").onclick=()=>{
 $("login").classList.add("hidden");
 $("registerPanel").classList.remove("hidden");
};

$("backToLogin").onclick=()=>{
 $("registerPanel").classList.add("hidden");
 $("login").classList.remove("hidden");
};

init().catch(e=>msg("loginMsg",e.message,true));
// Print Library ID Card
$("printIdCard").onclick=()=>{
 window.print();
};
