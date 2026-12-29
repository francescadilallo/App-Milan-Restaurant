import SafariServices
import UIKit
import WebKit

/// Mostra le pagine incluse nell'app. Tutto ciò che è esterno si apre fuori: Instagram nella sua app, i siti in Safari.
final class WebViewController: UIViewController {
    private let files = SiteFiles()
    private let bridge = Bridge()
    private var webView: WKWebView!
    private var lightStatusBar = true
    private var ready = false
    private var pendingPlace: String?, pendingTab: String?

    override var preferredStatusBarStyle: UIStatusBarStyle { lightStatusBar ? .lightContent : .darkContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(named: "LaunchBackground")

        let configuration = WKWebViewConfiguration()
        configuration.setURLSchemeHandler(files, forURLScheme: SiteFiles.scheme)
        if let url = Bundle.main.url(forResource: "bridge", withExtension: "js"), let source = try? String(contentsOf: url, encoding: .utf8) {
            configuration.userContentController.addUserScript(
                WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        configuration.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: "aperto")

        webView = WKWebView(frame: view.bounds, configuration: configuration)
        webView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        webView.allowsLinkPreview = false
        webView.isOpaque = false // finché la pagina non è pronta si vede lo sfondo dell'avvio
        webView.backgroundColor = .clear
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.scrollView.bounces = false
        view.addSubview(webView)

        let tabs = TabBar(in: view)
        tabs.onTap = { [weak self] index in
            self?.webView.evaluateJavaScript("document.querySelectorAll('.tab')[\(index)].click()", completionHandler: nil)
        }

        bridge.presenter = self
        bridge.onTabs = { [weak tabs] in tabs?.update($0) ?? false }
        bridge.onStatusBar = { [weak self] light in
            self?.lightStatusBar = light
            self?.setNeedsStatusBarAppearanceUpdate()
        }
        #if DEBUG
        webView.isInspectable = true
        if let clock = Automation.clock { configuration.userContentController.addUserScript(clock) }
        #endif
        loadHome()
    }

    private func loadHome() {
        var home = URLComponents(url: SiteFiles.home, resolvingAgainstBaseURL: false)!
        home.percentEncodedFragment = pendingPlace
        pendingPlace = nil
        webView.load(URLRequest(url: home.url!))
    }

    /// Un locale toccato nel widget.
    func open(place fragment: String) {
        guard isViewLoaded, ready else { pendingPlace = fragment; return }
        presentedViewController?.dismiss(animated: false)
        webView.callAsyncJavaScript("location.hash = place", arguments: ["place": "#" + fragment], in: nil, in: .page, completionHandler: nil)
    }

    /// Una scorciatoia dell'icona: "vicino", "mappa" o "preferiti".
    func open(tab: String) {
        guard isViewLoaded, ready else { pendingTab = tab; return }
        presentedViewController?.dismiss(animated: false)
        webView.callAsyncJavaScript("openShortcut(tab)", arguments: ["tab": tab], in: nil, in: .page, completionHandler: nil)
    }

    private func openOutside(_ url: URL) {
        if url.scheme == SiteFiles.scheme { // privacy e crediti
            guard let page = URL(string: url.lastPathComponent, relativeTo: SiteFiles.site) else { return }
            present(SFSafariViewController(url: page.absoluteURL), animated: true)
        } else if ["http", "https", "tel"].contains(url.scheme?.lowercased() ?? "") {
            UIApplication.shared.open(url)
        }
    }
}

extension WebViewController: WKNavigationDelegate, WKUIDelegate {
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url, action.targetFrame != nil else { return decisionHandler(.allow) } // le nuove finestre passano da createWebViewWith
        if url.scheme == SiteFiles.scheme || url.scheme == "about" || url.scheme == "blob" { return decisionHandler(.allow) }
        decisionHandler(.cancel)
        openOutside(url)
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction,
                 windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url { openOutside(url) }
        return nil
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        view.backgroundColor = .systemBackground
        ready = true
        if let place = pendingPlace { pendingPlace = nil; open(place: place) }
        if let tab = pendingTab { pendingTab = nil; open(tab: tab) }
        #if DEBUG
        Automation.run(in: webView)
        #endif
    }

    /// iOS può chiudere la pagina per liberare memoria: si riparte invece di restare con lo schermo vuoto.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        ready = false
        loadHome()
    }
}
