import SceneKit
import UIKit

final class VehicleSceneView: SCNView {
    private let vehicleHolder = SCNNode()
    private let cameraNode = SCNNode()
    private var vehicle: VehicleBuild?
    private var currentStyle: VehicleStyle?
    private var lastYaw: Float = .nan
    private var lastPitch: Double = .nan
    private var smoothedYaw: Float = 0
    private var roll: Float = 0
    private var suspension: Float = 0
    private var cameraScale: Float = 3.0
    private var lastSpeed: Double = 0
    private var brakeIntensity: Float = 0

    static let sideLength: CGFloat = 150

    init() {
        super.init(frame: CGRect(x: 0, y: 0, width: Self.sideLength, height: Self.sideLength), options: nil)
        backgroundColor = .clear
        isOpaque = false
        isUserInteractionEnabled = false
        antialiasingMode = .multisampling2X
        preferredFramesPerSecond = 60
        rendersContinuously = false
        isJitteringEnabled = false

        let scene = SCNScene()
        scene.background.contents = UIColor.clear
        scene.rootNode.addChildNode(vehicleHolder)

        let camera = SCNCamera()
        camera.usesOrthographicProjection = true
        camera.orthographicScale = 3.0
        camera.zNear = 0.1
        camera.zFar = 100
        cameraNode.camera = camera
        scene.rootNode.addChildNode(cameraNode)

        VehicleLighting.apply(to: scene, reflections: 0.7)

        self.scene = scene
        setPitch(60)
        configure(.default)
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) non utilisé") }

    func configure(_ style: VehicleStyle) {
        guard style != currentStyle else { return }
        currentStyle = style
        vehicle?.root.removeFromParentNode()
        let built = VehicleBuild(style: style)
        vehicleHolder.addChildNode(built.root)
        vehicle = built
    }

    func setPitch(_ pitch: Double) {
        guard abs(pitch - lastPitch) > 0.5 || lastPitch.isNaN else { return }
        lastPitch = pitch
        let elevation = Float((90 - min(80, max(0, pitch))) * .pi / 180)
        let distance: Float = 20
        cameraNode.position = SCNVector3(0, distance * sin(elevation), distance * cos(elevation))
        cameraNode.eulerAngles = SCNVector3(-elevation, 0, 0)
    }

    func update(relativeHeading: Double, speed: Double, dt: Double) {
        let targetYaw = Float(-relativeHeading * .pi / 180)

        if lastYaw.isNaN {
            smoothedYaw = targetYaw
        } else {
            var difference = targetYaw - smoothedYaw
            while difference > .pi { difference -= 2 * .pi }
            while difference < -.pi { difference += 2 * .pi }
            let smoothing = Float(min(1, max(0.08, dt * 7.5)))
            smoothedYaw += difference * smoothing
        }

        var turnDelta: Float = 0
        if !lastYaw.isNaN {
            turnDelta = targetYaw - lastYaw
            while turnDelta > .pi { turnDelta -= 2 * .pi }
            while turnDelta < -.pi { turnDelta += 2 * .pi }
        }
        lastYaw = targetYaw

        // La caisse penche vers l'extérieur du virage : à gauche quand on tourne à droite.
        let turnRate = abs(speed) > 0.2 ? turnDelta / Float(max(dt, 0.001)) : 0
        let targetRoll = max(-0.075, min(0.075, -turnRate * 0.055))
        roll += (targetRoll - roll) * Float(min(1, dt * 5.0))

        let speedFactor = Float(min(1, max(0, speed) / 28))
        let targetSuspension = sin(Float(CACurrentMediaTime() * 7.0)) * 0.006 * speedFactor
        suspension += (targetSuspension - suspension) * Float(min(1, dt * 9.0))

        // Ralentissement en m/s², lissé : la vitesse mesurée change par paliers, à chaque position GPS.
        let smoothedSpeed = lastSpeed + (speed - lastSpeed) * min(1, dt * 3)
        let deceleration = (lastSpeed - smoothedSpeed) / max(dt, 0.001)
        let targetBrake = Float(min(1, max(0, (deceleration - 0.5) / 1.5)))
        brakeIntensity += (targetBrake - brakeIntensity) * Float(min(1, dt * 8.0))
        lastSpeed = smoothedSpeed

        let targetScale: Float = 3.0 + speedFactor * 0.35
        cameraScale += (targetScale - cameraScale) * Float(min(1, dt * 2.5))
        cameraNode.camera?.orthographicScale = Double(cameraScale)

        vehicleHolder.eulerAngles.y = smoothedYaw
        vehicle?.body.eulerAngles = SCNVector3(-0.014 * brakeIntensity, 0, roll)
        vehicle?.body.position = SCNVector3(0, suspension, 0)

        vehicle?.animate(speed: Float(max(0, speed)), turnRate: turnRate, brake: brakeIntensity, dt: Float(dt))
    }
}
