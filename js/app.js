/* Feature 1 UI: shop sign-up/login, dashboard, create delivery,
 * customer link page, rider link page. Hash routing so links work on
 * any free static hosting:  #/  #/new  #/c/<token>  #/r/<token>        */
(function () {
  "use strict";
  var store = window.DeliveryStore.store;
  var app = document.getElementById("app");

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function linkFor(role, token) {
    var base = window.location.href.split("#")[0];
    return base + "#/" + (role === "customer" ? "c" : "r") + "/" + token;
  }

  function whatsappLink(mobile, message) {
    return "https://wa.me/91" + mobile + "?text=" + encodeURIComponent(message);
  }

  function formatTime(iso) {
    var d = new Date(iso);
    return d.toLocaleString("en-IN", {
      day: "numeric", month: "short", hour: "numeric", minute: "2-digit"
    });
  }

  var toastTimer = null;
  function toast(message) {
    var el = document.querySelector(".toast");
    if (!el) {
      el = document.createElement("div");
      el.className = "toast";
      document.body.appendChild(el);
    }
    el.textContent = message;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove("show"); }, 2400);
  }

  function copyText(text, label) {
    function done() { toast(label + " copied ✓"); }
    function fallback() {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); done(); }
      catch (e) { toast("Copy failed — long-press the link to copy it."); }
      document.body.removeChild(ta);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else fallback();
  }

  function brand(subtitle) {
    return '<div class="brand"><div class="brand-mark" aria-hidden="true">➤</div>' +
      "<h1>Delivery Tracking</h1></div>" +
      '<p class="subtitle">' + esc(subtitle) + "</p>";
  }

  /* ---------------- Shop sign-up / login ---------------- */
  function renderAuth() {
    app.innerHTML =
      brand("For local shops, restaurants and pharmacies. Create a delivery, send two links — customer and rider need no app.") +
      '<section class="card">' +
      "<h2>Create your shop account</h2>" +
      '<form id="signup-form" novalidate>' +
      '<label for="shop-name">Shop name</label>' +
      '<input id="shop-name" name="shopName" autocomplete="organization" placeholder="e.g. Sharma Kirana Store" required>' +
      '<label for="shop-mobile">Mobile number</label>' +
      '<input id="shop-mobile" name="mobile" inputmode="numeric" autocomplete="tel" placeholder="10-digit mobile" required>' +
      '<button class="btn btn-primary" type="submit">Create shop account</button>' +
      "</form>" +
      '<div class="divider">already have a shop?</div>' +
      '<form id="login-form" novalidate>' +
      '<label for="login-mobile">Mobile number</label>' +
      '<input id="login-mobile" name="mobile" inputmode="numeric" autocomplete="tel" placeholder="10-digit mobile" required>' +
      '<button class="btn btn-secondary" type="submit">Log in</button>' +
      "</form>" +
      '<div class="error" id="auth-error" role="alert"></div>' +
      "</section>" +
      '<p class="footer-note">Demo mode: your shop is saved only on this device. Real mobile login comes with Supabase in a later step.</p>';

    var errorBox = document.getElementById("auth-error");
    function showError(err) {
      errorBox.textContent = err.message;
      errorBox.classList.add("show");
    }
    document.getElementById("signup-form").addEventListener("submit", function (e) {
      e.preventDefault();
      try {
        store.signUpShop(
          document.getElementById("shop-name").value,
          document.getElementById("shop-mobile").value
        );
        render();
      } catch (err) { showError(err); }
    });
    document.getElementById("login-form").addEventListener("submit", function (e) {
      e.preventDefault();
      try {
        store.logInShop(document.getElementById("login-mobile").value);
        render();
      } catch (err) { showError(err); }
    });
  }

  /* ---------------- Dashboard ---------------- */
  function deliveryCard(d, shop) {
    var customerLink = linkFor("customer", d.customerToken);
    var riderLink = linkFor("rider", d.riderToken);
    var customerMsg = "Hello " + d.customerName + ", your delivery from " + shop.name +
      " (" + d.id + ") is on its way soon. Track it here: " + customerLink;
    var riderMsg = "Hello " + d.riderName + ", new delivery " + d.id + " from " + shop.name +
      ". Open your rider link: " + riderLink;
    return '<article class="card">' +
      '<div class="delivery-head"><span class="delivery-id">' + esc(d.id) + "</span>" +
      '<span class="status-pill">' + esc(d.status) + "</span></div>" +
      '<p class="meta">Created ' + esc(formatTime(d.createdAt)) +
      (d.orderRef ? " · Order ref: " + esc(d.orderRef) : "") + "</p>" +
      '<p class="detail"><strong>Customer</strong> ' + esc(d.customerName) + " · " + esc(d.customerMobile) + "</p>" +
      '<p class="detail"><strong>Rider</strong> ' + esc(d.riderName) + " · " + esc(d.riderMobile) + "</p>" +
      '<p class="detail"><strong>Pickup</strong> ' + esc(d.pickupNote) + "</p>" +
      '<p class="detail"><strong>Drop</strong> ' + esc(d.dropNote) + "</p>" +
      '<p class="link-label">Customer link</p>' +
      '<div class="btn-row">' +
      '<button class="btn btn-secondary btn-small" data-copy="' + esc(customerLink) + '" data-label="Customer link">Copy</button>' +
      '<a class="btn btn-secondary btn-small" href="' + esc(customerLink) + '" target="_blank" rel="noopener">Open</a>' +
      '<a class="btn btn-whatsapp btn-small" href="' + esc(whatsappLink(d.customerMobile, customerMsg)) + '" target="_blank" rel="noopener">WhatsApp</a>' +
      "</div>" +
      '<p class="link-label">Rider link</p>' +
      '<div class="btn-row">' +
      '<button class="btn btn-secondary btn-small" data-copy="' + esc(riderLink) + '" data-label="Rider link">Copy</button>' +
      '<a class="btn btn-secondary btn-small" href="' + esc(riderLink) + '" target="_blank" rel="noopener">Open</a>' +
      '<a class="btn btn-whatsapp btn-small" href="' + esc(whatsappLink(d.riderMobile, riderMsg)) + '" target="_blank" rel="noopener">WhatsApp</a>' +
      "</div></article>";
  }

  function renderDashboard(shop) {
    var deliveries = store.listDeliveries(shop.id);
    var justCreated = sessionStorage.getItem("dtmvp_just_created");
    sessionStorage.removeItem("dtmvp_just_created");

    app.innerHTML =
      '<div class="topbar"><div>' +
      '<p class="shop-name">' + esc(shop.name) + "</p>" +
      '<p class="shop-mobile">Shop mobile: ' + esc(shop.mobile) + "</p></div>" +
      '<button class="link-btn" id="logout">Log out</button></div>' +
      '<a class="btn btn-primary" href="#/new">+ Create delivery</a>' +
      '<p class="subtitle" style="margin-top:20px">' +
      (deliveries.length
        ? deliveries.length + (deliveries.length === 1 ? " delivery" : " deliveries") + ", newest first"
        : "No deliveries yet") +
      "</p>" +
      (justCreated
        ? '<div class="success">Delivery <strong>' + esc(justCreated) + "</strong> created ✓ Send the customer link and rider link below on WhatsApp.</div>"
        : "") +
      (deliveries.length
        ? deliveries.map(function (d) { return deliveryCard(d, shop); }).join("")
        : '<div class="card empty">Tap <strong>Create delivery</strong> to make your first customer and rider links.</div>') +
      '<p class="footer-note">Demo mode: links open on this device only, until Supabase is connected.</p>';

    document.getElementById("logout").addEventListener("click", function () {
      store.logOut();
      window.location.hash = "#/";
      render();
    });
    app.querySelectorAll("[data-copy]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        copyText(btn.getAttribute("data-copy"), btn.getAttribute("data-label"));
      });
    });
  }

  /* ---------------- Create delivery ---------------- */
  function renderNew(shop) {
    app.innerHTML =
      '<p><a href="#/" class="link-btn">← Back to deliveries</a></p>' +
      "<h1>Create delivery</h1>" +
      '<p class="subtitle">Only these details. You will get a customer link and a rider link.</p>' +
      '<section class="card"><form id="delivery-form" novalidate>' +
      '<label for="customer-name">Customer name</label>' +
      '<input id="customer-name" autocomplete="off" placeholder="e.g. Priya Sharma" required>' +
      '<label for="customer-mobile">Customer mobile</label>' +
      '<input id="customer-mobile" inputmode="numeric" autocomplete="off" placeholder="10-digit mobile" required>' +
      '<label for="rider-name">Rider name</label>' +
      '<input id="rider-name" autocomplete="off" placeholder="e.g. Ramesh" required>' +
      '<label for="rider-mobile">Rider mobile</label>' +
      '<input id="rider-mobile" inputmode="numeric" autocomplete="off" placeholder="10-digit mobile" required>' +
      '<label for="pickup-note">Pickup note</label>' +
      '<textarea id="pickup-note" placeholder="Where the rider picks up — e.g. Shop counter, ask for the blue bag"></textarea>' +
      '<label for="drop-note">Drop note</label>' +
      '<textarea id="drop-note" placeholder="Where the rider delivers — e.g. Green Heights, Tower B, near the main gate"></textarea>' +
      '<label for="order-ref">Order reference <span class="hint">(optional)</span></label>' +
      '<input id="order-ref" autocomplete="off" placeholder="e.g. Bill no. 123">' +
      '<button class="btn btn-primary" type="submit">Create delivery &amp; links</button>' +
      '<div class="error" id="delivery-error" role="alert"></div>' +
      "</form></section>";

    document.getElementById("delivery-form").addEventListener("submit", function (e) {
      e.preventDefault();
      try {
        var delivery = store.createDelivery(shop.id, {
          customerName: document.getElementById("customer-name").value,
          customerMobile: document.getElementById("customer-mobile").value,
          riderName: document.getElementById("rider-name").value,
          riderMobile: document.getElementById("rider-mobile").value,
          pickupNote: document.getElementById("pickup-note").value,
          dropNote: document.getElementById("drop-note").value,
          orderRef: document.getElementById("order-ref").value
        });
        sessionStorage.setItem("dtmvp_just_created", delivery.id);
        window.location.hash = "#/";
        render();
      } catch (err) {
        var box = document.getElementById("delivery-error");
        box.textContent = err.message;
        box.classList.add("show");
      }
    });
  }

  /* ---------------- Customer / rider link pages ---------------- */
  function renderNotFound() {
    app.innerHTML =
      brand("This link does not look right.") +
      '<section class="card empty">' +
      "<h2>Link not found</h2>" +
      "<p>This delivery link is invalid or has expired. Please ask the shop to send you a fresh link.</p>" +
      '<p class="hint">In demo mode, links only open on the same phone/browser where the shop created them.</p>' +
      "</section>";
  }

  function renderCustomer(found) {
    var d = found.delivery, shop = found.shop;
    app.innerHTML =
      brand("Your delivery from " + (shop ? shop.name : "the shop")) +
      '<section class="card">' +
      '<div class="delivery-head"><span class="delivery-id">' + esc(d.id) + "</span>" +
      '<span class="status-pill">' + esc(d.status) + "</span></div>" +
      '<p class="detail"><strong>Shop</strong> ' + esc(shop ? shop.name : "—") + "</p>" +
      '<p class="detail"><strong>Rider</strong> ' + esc(d.riderName) + "</p>" +
      '<div class="code-box"><div class="code">' + esc(d.code) + "</div>" +
      "<p>Your delivery code. Give this code to the rider only when your delivery arrives.</p></div>" +
      '<div class="coming-next"><strong>Live tracking coming next</strong>' +
      "Soon this page will ask you to share your location and show the rider live on a map. (Features 2–4)</div>" +
      "</section>" +
      '<p class="footer-note">No app needed — this link is your delivery page.</p>';
  }

  function renderRider(found) {
    var d = found.delivery, shop = found.shop;
    app.innerHTML =
      brand("Delivery job from " + (shop ? shop.name : "the shop")) +
      '<section class="card">' +
      '<div class="delivery-head"><span class="delivery-id">' + esc(d.id) + "</span>" +
      '<span class="status-pill">' + esc(d.status) + "</span></div>" +
      '<p class="detail"><strong>Customer</strong> ' + esc(d.customerName) + "</p>" +
      '<p class="detail"><strong>Pickup</strong> ' + esc(d.pickupNote) + "</p>" +
      '<p class="detail"><strong>Drop</strong> ' + esc(d.dropNote) + "</p>" +
      (d.orderRef ? '<p class="detail"><strong>Order ref</strong> ' + esc(d.orderRef) + "</p>" : "") +
      '<div class="coming-next"><strong>Location &amp; directions coming next</strong>' +
      "Soon this page will show the customer location, open directions, and share your live GPS with the shop and customer. (Features 2–3)</div>" +
      "</section>" +
      '<p class="footer-note">Ask the customer for their 4-digit delivery code when you hand over the delivery.</p>';
  }

  /* ---------------- Router ---------------- */
  function render() {
    var hash = window.location.hash || "#/";
    var parts = hash.replace(/^#\//, "").split("/");
    window.scrollTo(0, 0);

    if (parts[0] === "c" || parts[0] === "r") {
      var role = parts[0] === "c" ? "customer" : "rider";
      var found = store.findByToken(role, decodeURIComponent(parts[1] || ""));
      if (!found) return renderNotFound();
      return role === "customer" ? renderCustomer(found) : renderRider(found);
    }

    var shop = store.currentShop();
    if (!shop) return renderAuth();
    if (parts[0] === "new") return renderNew(shop);
    return renderDashboard(shop);
  }

  window.addEventListener("hashchange", render);
  render();
})();
