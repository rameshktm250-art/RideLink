import Foundation
import UIKit
import MediaPlayer
import AVFoundation
import Capacitor

/// Music for the map screen:
///  - which music apps are on this phone (Apple Music, Spotify, YouTube Music), to list only those
///  - Apple Music: song, artist, cover, playing or not, and play / pause / next / previous
///  - open any of them
/// iOS lets an app control only Apple Music this way; other apps need their own SDK.
@objc(MusicControlPlugin)
public class MusicControlPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MusicControlPlugin"
    public let jsName = "MusicControl"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "installed", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "appleState", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestApple", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "appleControl", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openApp", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "otherAudio", returnType: CAPPluginReturnPromise)
    ]
    private var watching = false
    private static let urls: [String: String] = ["apple": "music://", "spotify": "spotify://", "youtubeMusic": "youtubemusic://"]

    @objc func installed(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            var out: [String: Bool] = [:]
            for (k, u) in MusicControlPlugin.urls { out[k] = URL(string: u).map { UIApplication.shared.canOpenURL($0) } ?? false }
            call.resolve(out)
        }
    }

    private func authString() -> String {
        switch MPMediaLibrary.authorizationStatus() {
        case .authorized: return "granted"
        case .denied, .restricted: return "denied"
        default: return "prompt"
        }
    }

    private func state() -> [String: Any] {
        var out: [String: Any] = ["access": authString(), "playing": false]
        guard MPMediaLibrary.authorizationStatus() == .authorized else { return out }
        let p = MPMusicPlayerController.systemMusicPlayer
        out["playing"] = p.playbackState == .playing
        if let item = p.nowPlayingItem {
            out["title"] = item.title ?? ""
            out["artist"] = item.artist ?? ""
            if let art = item.artwork?.image(at: CGSize(width: 96, height: 96)), let jpg = art.jpegData(compressionQuality: 0.7) {
                out["art"] = "data:image/jpeg;base64," + jpg.base64EncodedString()
            }
        }
        return out
    }

    private func watch() {
        guard !watching, MPMediaLibrary.authorizationStatus() == .authorized else { return }
        watching = true
        let p = MPMusicPlayerController.systemMusicPlayer
        p.beginGeneratingPlaybackNotifications()
        let nc = NotificationCenter.default
        for n in [Notification.Name.MPMusicPlayerControllerNowPlayingItemDidChange, .MPMusicPlayerControllerPlaybackStateDidChange] {
            nc.addObserver(forName: n, object: p, queue: .main) { [weak self] _ in
                guard let self = self else { return }
                self.notifyListeners("apple", data: self.state())
            }
        }
    }

    @objc func appleState(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.watch(); call.resolve(self.state()) }
    }

    @objc func requestApple(_ call: CAPPluginCall) {
        MPMediaLibrary.requestAuthorization { _ in
            DispatchQueue.main.async { self.watch(); call.resolve(self.state()) }
        }
    }

    @objc func appleControl(_ call: CAPPluginCall) {
        let action = call.getString("action") ?? ""
        DispatchQueue.main.async {
            guard MPMediaLibrary.authorizationStatus() == .authorized else { call.reject("No access to Apple Music"); return }
            let p = MPMusicPlayerController.systemMusicPlayer
            switch action {
            case "play": p.play()
            case "pause": p.pause()
            case "next": p.skipToNextItem()
            case "prev": p.skipToPreviousItem()
            default: break
            }
            call.resolve(self.state())
        }
    }

    @objc func openApp(_ call: CAPPluginCall) {
        let app = call.getString("app") ?? ""
        DispatchQueue.main.async {
            guard let s = MusicControlPlugin.urls[app], let u = URL(string: s) else { call.reject("Unknown app"); return }
            UIApplication.shared.open(u, options: [:]) { ok in call.resolve(["opened": ok]) }
        }
    }

    /// Is any other app playing sound right now (Spotify, YouTube Music, Apple Music…)? iOS tells every app this.
    @objc func otherAudio(_ call: CAPPluginCall) {
        let session = AVAudioSession.sharedInstance()
        call.resolve(["playing": session.isOtherAudioPlaying || session.secondaryAudioShouldBeSilencedHint])
    }
}
